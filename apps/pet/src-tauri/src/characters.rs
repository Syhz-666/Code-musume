use base64::{engine::general_purpose::STANDARD, Engine as _};
use code_musume_contracts::*;
use code_musume_hook::runtime::{atomic_write, config_dir};
use image::{GenericImageView, ImageReader};
use std::{
    collections::BTreeMap,
    fs,
    io::Cursor,
    path::{Path, PathBuf},
};

pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
fn root() -> PathBuf {
    config_dir().join("characters")
}
fn clips() -> BTreeMap<String, Clip> {
    [
        ("idle", 0, 6),
        ("thinking", 7, 6),
        ("working", 7, 6),
        ("waiting-permission", 6, 6),
        ("done", 8, 6),
        ("notification", 3, 4),
        ("error", 5, 8),
        ("sleeping", 0, 1),
        ("touch", 4, 5),
        ("drag-right", 1, 8),
        ("drag-left", 2, 8),
    ]
    .into_iter()
    .map(|(s, row, frames)| {
        (
            s.into(),
            Clip {
                image: None,
                row,
                column: 0,
                frames,
                fps: if s == "idle" { 6.0 } else { 10.0 },
                looping: !matches!(s, "touch" | "done" | "notification"),
            },
        )
    })
    .collect()
}
pub fn builtin() -> CharacterManifest {
    // Share the manifest with the browser preview; embed artwork in the desktop binary.
    serde_json::from_str(include_str!("../../assets/builtin/musume.json"))
        .expect("bundled character manifest must be valid")
}
fn image_bytes(path: &Path) -> Result<Vec<u8>, String> {
    if fs::metadata(path).map_err(|_| "图片不存在")?.len() > 20 * 1024 * 1024 {
        return Err("图片不能超过 20MiB".into());
    }
    fs::read(path).map_err(|e| e.to_string())
}
fn decode(bytes: &[u8]) -> Result<image::DynamicImage, String> {
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?;
    if !matches!(
        reader.format(),
        Some(image::ImageFormat::Png | image::ImageFormat::WebP)
    ) {
        return Err("仅接受 PNG / WebP".into());
    }
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);
    reader.decode().map_err(|_| "图片损坏或解码资源超限".into())
}
const IMPORTED_FORM_MAX_PIXELS: u64 = 32 * 1024 * 1024;

fn validate(
    m: &CharacterManifest,
    dir: &Path,
    max_decoded_pixels: Option<u64>,
) -> Result<(), String> {
    if m.schema_version != 1
        || !valid_id(&m.id)
        || m.forms.is_empty()
        || m.forms.len() > 16
        || !m.forms.iter().any(|f| f.id == m.default_form)
    {
        return Err("角色元信息无效".into());
    }
    let mut ids = std::collections::BTreeSet::new();
    for f in &m.forms {
        if !valid_id(&f.id)
            || !ids.insert(&f.id)
            || f.cell_width == 0
            || f.cell_height == 0
            || f.cell_width > 1024
            || f.cell_height > 1024
            || f.columns == 0
            || f.columns > 64
        {
            return Err("形态布局无效".into());
        }
        if f.clips.is_empty() || !f.clips.contains_key("idle") {
            return Err("图集尺寸或动作无效".into());
        }
        if asset_names(f).len() > 16 {
            return Err("图集页数超限".into());
        }
        let mut decoded_pixels = 0_u64;
        for name in asset_names(f) {
            if Path::new(name).components().count() != 1
                || !matches!(
                    Path::new(name).extension().and_then(|s| s.to_str()),
                    Some("png" | "webp")
                )
            {
                return Err("图片必须是包内 PNG / WebP 文件".into());
            }
            let path = dir
                .join(name)
                .canonicalize()
                .map_err(|_| "角色图片不存在")?;
            let canonical = dir.canonicalize().map_err(|e| e.to_string())?;
            if !path.starts_with(&canonical) {
                return Err("角色图片路径越界".into());
            }
            let bytes = image_bytes(&path)?;
            let format = image::guess_format(&bytes).map_err(|_| "图片格式无效")?;
            let expected = if name.ends_with(".png") {
                image::ImageFormat::Png
            } else {
                image::ImageFormat::WebP
            };
            if format != expected {
                return Err("图片扩展名与内容不一致".into());
            }
            let img = decode(&bytes)?;
            let (w, h) = img.dimensions();
            decoded_pixels += u64::from(w) * u64::from(h);
            if max_decoded_pixels.is_some_and(|max| decoded_pixels > max) {
                return Err("图集总解码尺寸超限".into());
            }
            if w != f.cell_width * f.columns || h % f.cell_height != 0 {
                return Err("图集尺寸或动作无效".into());
            }
            for c in f
                .clips
                .values()
                .filter(|clip| clip.image.as_deref().unwrap_or(&f.image) == name)
            {
                let end = c
                    .row
                    .checked_mul(f.columns)
                    .and_then(|start| start.checked_add(c.column))
                    .and_then(|start| start.checked_add(c.frames));
                if c.row >= h / f.cell_height
                    || c.column >= f.columns
                    || c.frames == 0
                    || c.frames > 1024
                    || end.is_none_or(|end| end > (h / f.cell_height) * f.columns)
                    || !c.fps.is_finite()
                    || !(1.0..=60.0).contains(&c.fps)
                {
                    return Err("动画行、帧数或帧率无效".into());
                }
            }
        }
    }
    if m.agent_forms
        .values()
        .any(|id| !m.forms.iter().any(|f| &f.id == id))
    {
        return Err("agent 映射引用了不存在的形态".into());
    }
    Ok(())
}
pub fn load(id: &str) -> Result<CharacterManifest, String> {
    if id == "builtin" {
        return Ok(builtin());
    }
    if !valid_id(id) {
        return Err("角色 ID 无效".into());
    }
    let dir = root().join(id);
    let b = fs::read(dir.join("musume.json")).map_err(|_| "找不到角色包")?;
    if b.len() > 256 * 1024 {
        return Err("角色配置过大".into());
    }
    let m: CharacterManifest = serde_json::from_slice(&b).map_err(|_| "角色配置损坏")?;
    if m.id != id {
        return Err("角色目录与 ID 不一致".into());
    }
    validate(&m, &dir, Some(IMPORTED_FORM_MAX_PIXELS))?;
    Ok(m)
}
pub fn list() -> Vec<CharacterManifest> {
    let mut out = vec![builtin()];
    if let Ok(entries) = fs::read_dir(root()) {
        for e in entries.flatten() {
            if let Some(id) = e.file_name().to_str() {
                if let Ok(m) = load(id) {
                    out.push(m);
                }
            }
        }
    }
    out
}
fn asset_names(form: &CharacterForm) -> std::collections::BTreeSet<&str> {
    std::iter::once(form.image.as_str())
        .chain(form.clips.values().filter_map(|clip| clip.image.as_deref()))
        .collect()
}
#[cfg(test)]
pub fn asset(id: &str, form: &str) -> Result<String, String> {
    asset_page(id, form, None)
}
pub fn asset_page(id: &str, form: &str, image: Option<&str>) -> Result<String, String> {
    let m = load(id)?;
    let f = m.forms.iter().find(|f| f.id == form).ok_or("找不到形态")?;
    let name = image.unwrap_or(&f.image);
    if !asset_names(f).contains(name) {
        return Err("找不到角色图集".into());
    }
    let mime = if name.ends_with(".webp") {
        "image/webp"
    } else {
        "image/png"
    };
    let bytes = if id == "builtin" {
        let bytes: &[u8] = match name {
            "base-rig.png" => include_bytes!("../../assets/builtin/base-rig.png"),
            "spritesheet.png" => include_bytes!("../../assets/builtin/spritesheet.png"),
            "thinking.png" => include_bytes!("../../assets/builtin/thinking.png"),
            "working.png" => include_bytes!("../../assets/builtin/working.png"),
            "attention.png" => include_bytes!("../../assets/builtin/attention.png"),
            "claude-codex-change.webp" => {
                include_bytes!("../../assets/builtin/claude-codex-change.webp")
            }
            "claude-homewear-change.webp" => {
                include_bytes!("../../assets/builtin/claude-homewear-change.webp")
            }
            "claude-idle.webp" => include_bytes!("../../assets/builtin/claude-idle.webp"),
            "claude-reactions.webp" => include_bytes!("../../assets/builtin/claude-reactions.webp"),
            "claude-sleeping.webp" => include_bytes!("../../assets/builtin/claude-sleeping.webp"),
            "claude-rest.webp" => include_bytes!("../../assets/builtin/claude-rest.webp"),
            "claude-thinking.webp" => include_bytes!("../../assets/builtin/claude-thinking.webp"),
            "claude-work.webp" => include_bytes!("../../assets/builtin/claude-work.webp"),
            "codex-idle.png" => include_bytes!("../../assets/builtin/codex-idle.png"),
            "codex-reactions.webp" => include_bytes!("../../assets/builtin/codex-reactions.webp"),
            "codex-rest.webp" => include_bytes!("../../assets/builtin/codex-rest.webp"),
            "codex-thinking.webp" => include_bytes!("../../assets/builtin/codex-thinking.webp"),
            "codex-work.webp" => include_bytes!("../../assets/builtin/codex-work.webp"),
            "costume-change.webp" => include_bytes!("../../assets/builtin/costume-change.webp"),
            "sleeping.png" => include_bytes!("../../assets/builtin/sleeping.png"),
            "error.png" => include_bytes!("../../assets/builtin/error.png"),
            _ => return Err("找不到角色图集".into()),
        };
        STANDARD.encode(bytes)
    } else {
        STANDARD.encode(image_bytes(&root().join(id).join(name))?)
    };
    Ok(format!("data:{mime};base64,{bytes}"))
}
pub fn import(source: &Path) -> Result<CharacterManifest, String> {
    let dir = if source.is_dir() {
        source.to_path_buf()
    } else {
        source.parent().ok_or("来源路径无效")?.to_path_buf()
    };
    if source.is_dir() && dir.join("musume.json").exists() {
        let b = fs::read(dir.join("musume.json")).map_err(|e| e.to_string())?;
        if b.len() > 256 * 1024 {
            return Err("角色配置过大".into());
        }
        let mut m: CharacterManifest = serde_json::from_slice(&b).map_err(|_| "角色配置损坏")?;
        validate(&m, &dir, Some(IMPORTED_FORM_MAX_PIXELS))?;
        m.id = format!("import-{}", uuid::Uuid::new_v4().simple());
        let target = root().join(&m.id);
        fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        for name in m
            .forms
            .iter()
            .flat_map(asset_names)
            .collect::<std::collections::BTreeSet<_>>()
        {
            fs::copy(dir.join(name), target.join(name)).map_err(|e| e.to_string())?;
        }
        copy_metadata(&dir, &target)?;
        atomic_write(&target.join("musume.original.json"), &b)?;
        atomic_write(
            &target.join("musume.json"),
            &serde_json::to_vec_pretty(&m).unwrap(),
        )?;
        return Ok(m);
    }
    let image = if source.is_file() {
        source.to_path_buf()
    } else {
        [dir.join("spritesheet.webp"), dir.join("spritesheet.png")]
            .into_iter()
            .find(|p| p.is_file())
            .ok_or("目录中没有 spritesheet.png / webp")?
    };
    let b = image_bytes(&image)?;
    let img = decode(&b)?;
    validate_codex_sheet(&img)?;
    let h = img.height();
    let id = format!("import-{}", uuid::Uuid::new_v4().simple());
    let target = root().join(&id);
    fs::create_dir_all(&target).map_err(|e| e.to_string())?;
    let ext = if image::guess_format(&b).ok() == Some(image::ImageFormat::Png) {
        "png"
    } else {
        "webp"
    };
    let name = format!("spritesheet.{ext}");
    atomic_write(&target.join(&name), &b)?;
    let mut label = "导入角色".to_string();
    let license = copy_metadata(&dir, &target)?;
    if let Ok(data) = fs::read(target.join("pet.original.json")) {
        if let Ok(v) = serde_json::from_slice::<serde_json::Value>(&data) {
            label = v["displayName"]
                .as_str()
                .or_else(|| v["name"].as_str())
                .unwrap_or(&label)
                .chars()
                .take(80)
                .collect();
        }
    }
    let m = CharacterManifest {
        schema_version: 1,
        id,
        name: label,
        default_form: "default".into(),
        agent_forms: BTreeMap::new(),
        forms: vec![CharacterForm {
            id: "default".into(),
            image: name,
            cell_width: 192,
            cell_height: 208,
            columns: 8,
            clips: clips(),
            look_rows: h == 2288,
        }],
        license,
    };
    atomic_write(
        &target.join("musume.json"),
        &serde_json::to_vec_pretty(&m).unwrap(),
    )?;
    Ok(m)
}

fn validate_codex_sheet(img: &image::DynamicImage) -> Result<(), String> {
    let (w, h) = img.dimensions();
    if w != 1536 || !matches!(h, 1872 | 2288) {
        return Err("Codex 图集必须为 1536×1872（v1）或 1536×2288（v2）".into());
    }
    let rgba = img.to_rgba8();
    let counts = [6, 8, 8, 4, 5, 8, 6, 6, 6, 8, 8];
    for row in 0..h / 208 {
        for col in 0..8 {
            let mut visible = false;
            for y in row * 208..(row + 1) * 208 {
                for x in col * 192..(col + 1) * 192 {
                    visible |= rgba.get_pixel(x, y).0[3] > 0;
                }
            }
            if (col < counts[row as usize]) != visible {
                return Err(format!(
                    "图集第 {} 行第 {} 格为空或填充了应透明的格",
                    row + 1,
                    col + 1
                ));
            }
        }
    }
    Ok(())
}

fn copy_metadata(dir: &Path, target: &Path) -> Result<Option<String>, String> {
    let canonical = dir.canonicalize().map_err(|e| e.to_string())?;
    let mut license = None;
    for name in [
        "pet.json",
        "LICENSE",
        "LICENSE.txt",
        "LICENSE.md",
        "ATTRIBUTION.md",
    ] {
        let path = dir.join(name);
        if !path.is_file() {
            continue;
        }
        let path = path.canonicalize().map_err(|e| e.to_string())?;
        if !path.starts_with(&canonical) {
            return Err("授权或元数据路径越界".into());
        }
        if fs::metadata(&path).map_err(|e| e.to_string())?.len() > 64 * 1024 {
            return Err("授权或元数据超过 64KiB".into());
        }
        let bytes = fs::read(path).map_err(|e| e.to_string())?;
        atomic_write(
            &target.join(if name == "pet.json" {
                "pet.original.json"
            } else {
                name
            }),
            &bytes,
        )?;
        if name.starts_with("LICENSE") {
            license = Some(format!("原包授权见 {name}"));
        }
    }
    Ok(license)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn base_rig_allows_manual_and_agent_selection_without_changing_defaults() {
        let mut config = Config::default();
        let manifest = crate::validate_config(&config).unwrap();
        assert_eq!(manifest.name, "代码娘");
        assert_eq!(manifest.default_form, "default");
        assert_eq!(manifest.agent_forms["codex"], "codex");
        assert_eq!(manifest.agent_forms["claude-code"], "claude");
        assert!(manifest.agent_forms.values().all(|id| id != "base-rig"));
        config.form_lock = Some("base-rig".into());
        crate::validate_config(&config).unwrap();
        assert!(asset("builtin", "base-rig")
            .unwrap()
            .starts_with("data:image/png;base64,"));
        config.form_lock = None;
        for agent in ["codex", "claude-code"] {
            config.agent_forms.insert(agent.into(), "base-rig".into());
            crate::validate_config(&config).unwrap();
        }
        config.agent_forms.insert("codex".into(), "missing".into());
        assert!(crate::validate_config(&config).is_err());
    }
    #[test]
    fn builtin_pages_have_aligned_states_and_shared_transition_endpoints() {
        let manifest = builtin();
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/builtin");
        validate(&manifest, &dir, None).unwrap();
        let bytes = include_bytes!("../../assets/builtin/spritesheet.png");
        let image = decode(bytes).unwrap().to_rgba8();
        assert_eq!(image.dimensions(), (3072, 3536));
        let codex_idle_bytes = include_bytes!("../../assets/builtin/codex-idle.png");
        let codex_idle = decode(codex_idle_bytes).unwrap().to_rgba8();
        assert_eq!(codex_idle.dimensions(), (3072, 3328));
        let thinking_bytes = include_bytes!("../../assets/builtin/thinking.png");
        let thinking = decode(thinking_bytes).unwrap().to_rgba8();
        assert_eq!(thinking.dimensions(), (3072, 3328));
        let working_bytes = include_bytes!("../../assets/builtin/working.png");
        let working = decode(working_bytes).unwrap().to_rgba8();
        assert_eq!(working.dimensions(), (3072, 2080));
        let attention_bytes = include_bytes!("../../assets/builtin/attention.png");
        let attention = decode(attention_bytes).unwrap().to_rgba8();
        assert_eq!(attention.dimensions(), (3072, 2912));
        let sleeping_bytes = include_bytes!("../../assets/builtin/sleeping.png");
        let sleeping = decode(sleeping_bytes).unwrap().to_rgba8();
        assert_eq!(sleeping.dimensions(), (3072, 1664));
        let error_bytes = include_bytes!("../../assets/builtin/error.png");
        let error = decode(error_bytes).unwrap().to_rgba8();
        assert_eq!(error.dimensions(), (3072, 1040));
        let states = [
            "idle",
            "thinking",
            "working",
            "waiting-permission",
            "notification",
            "done",
            "error",
            "sleeping",
        ];
        for form in manifest.forms.iter().filter(|form| form.id == "default") {
            assert_eq!(form.clips.len(), states.len() + 14);
            for state in &states {
                let clip = &form.clips[*state];
                if *state == "thinking" {
                    assert_eq!(clip.image.as_deref(), Some("thinking.png"));
                    assert_eq!(clip.frames, 120);
                    assert_eq!(clip.row * form.columns + clip.column, 60);
                    continue;
                }
                if *state == "working" {
                    assert_eq!(clip.image.as_deref(), Some("working.png"));
                    assert_eq!(clip.frames, 88);
                    assert_eq!(clip.row * form.columns + clip.column, 36);
                    continue;
                }
                if *state == "waiting-permission" {
                    assert_eq!(clip.image.as_deref(), Some("attention.png"));
                    assert_eq!(clip.frames, 85);
                    assert_eq!(clip.row * form.columns + clip.column, 37);
                    assert!(clip.looping);
                    continue;
                }
                if *state == "notification" {
                    assert_eq!(clip.image.as_deref(), Some("attention.png"));
                    assert_eq!(clip.frames, 43);
                    assert_eq!(clip.row * form.columns + clip.column, 169);
                    assert!(!clip.looping);
                    continue;
                }
                if *state == "done" {
                    assert_eq!(clip.image.as_deref(), Some("thinking.png"));
                    assert_eq!(clip.frames, 36);
                    assert_eq!(clip.row * form.columns + clip.column, 210);
                    assert!(!clip.looping);
                    continue;
                }
                if *state == "sleeping" {
                    assert_eq!(clip.image.as_deref(), Some("sleeping.png"));
                    assert_eq!(clip.frames, 91);
                    assert_eq!(clip.fps, 24.0);
                    assert_eq!(clip.row * form.columns + clip.column, 17);
                    assert!(clip.looping);
                    continue;
                }
                if *state == "error" {
                    assert_eq!(clip.image.as_deref(), Some("error.png"));
                    assert_eq!(clip.frames, 1);
                    assert_eq!(clip.row * form.columns + clip.column, 33);
                    assert!(!clip.looping);
                    continue;
                }
                assert_eq!(*state, "idle");
                assert_eq!(clip.row * form.columns + clip.column, 0);
                assert_eq!(clip.frames, 243);
            }
            assert_eq!(form.clips["idle"].fps, 24.0);
            assert!(form.clips["idle"].looping);
            assert!(form.clips["idle"].image.is_none());
            assert!(asset_page("builtin", &form.id, Some("codex-idle.png")).is_err());
            assert_eq!(form.clips["thinking-enter"].frames, 60);
            assert_eq!(form.clips["thinking-exit"].frames, 30);
            assert_eq!(form.clips["working-enter"].frames, 36);
            assert_eq!(form.clips["working-exit"].frames, 30);
            assert_eq!(form.clips["waiting-permission-enter"].frames, 37);
            assert_eq!(form.clips["waiting-permission-exit"].frames, 24);
            let notification_enter = &form.clips["notification-enter"];
            assert_eq!(notification_enter.image.as_deref(), Some("attention.png"));
            assert_eq!(notification_enter.frames, 23);
            assert_eq!(
                notification_enter.row * form.columns + notification_enter.column,
                146
            );
            assert!(!notification_enter.looping);
            let done_enter = &form.clips["done-enter"];
            assert!(done_enter.image.is_none());
            assert_eq!(done_enter.frames, 25);
            assert_eq!(done_enter.row * form.columns + done_enter.column, 245);
            assert!(!done_enter.looping);
            for (key, slot, fps) in [("sleeping-enter", 0, 24.0), ("sleeping-exit", 108, 48.0)] {
                let clip = &form.clips[key];
                assert_eq!(clip.image.as_deref(), Some("sleeping.png"));
                assert_eq!(clip.row * form.columns + clip.column, slot);
                assert_eq!(clip.frames, 17);
                assert_eq!(clip.fps, fps);
                assert!(!clip.looping);
            }
            for (key, slot, fps) in [("error-enter", 0, 24.0), ("error-exit", 34, 60.0)] {
                let clip = &form.clips[key];
                assert_eq!(clip.image.as_deref(), Some("error.png"));
                assert_eq!(clip.row * form.columns + clip.column, slot);
                assert_eq!(clip.frames, 33);
                assert_eq!(clip.fps, fps);
                assert!(!clip.looping);
            }
            assert_eq!(
                asset_page("builtin", &form.id, Some("error.png")).unwrap(),
                format!("data:image/png;base64,{}", STANDARD.encode(error_bytes))
            );
            assert_eq!(
                asset_page("builtin", &form.id, Some("sleeping.png")).unwrap(),
                format!("data:image/png;base64,{}", STANDARD.encode(sleeping_bytes))
            );
            assert_eq!(
                asset_page("builtin", &form.id, Some("attention.png")).unwrap(),
                format!("data:image/png;base64,{}", STANDARD.encode(attention_bytes))
            );
            assert_eq!(
                asset_page("builtin", &form.id, Some("working.png")).unwrap(),
                format!("data:image/png;base64,{}", STANDARD.encode(working_bytes))
            );
            assert_eq!(
                asset_page("builtin", &form.id, Some("thinking.png")).unwrap(),
                format!("data:image/png;base64,{}", STANDARD.encode(thinking_bytes))
            );
            assert_eq!(
                asset("builtin", &form.id).unwrap(),
                format!("data:image/png;base64,{}", STANDARD.encode(bytes))
            );
        }
        for (page, count) in [
            (&image, 270),
            (&codex_idle, 243),
            (&thinking, 246),
            (&working, 154),
            (&attention, 212),
            (&sleeping, 125),
            (&error, 67),
        ] {
            for slot in 0..count {
                let mut last_solid_y = None;
                for y in 0..208 {
                    for x in 0..192 {
                        let [r, g, b, a] =
                            page.get_pixel(slot % 16 * 192 + x, slot / 16 * 208 + y).0;
                        if a >= 128 {
                            last_solid_y = Some(y);
                        }
                        if x == 0 || x == 191 || y == 0 || y == 207 {
                            assert_eq!(a, 0, "frame must have transparent borders");
                        }
                        assert!(
                            !(a > 32 && g > 140 && i16::from(g) - i16::from(r.max(b)) > 45),
                            "green-screen residue in slot {slot}"
                        );
                    }
                }
                assert!(
                    matches!(last_solid_y, Some(198..=201)),
                    "slot {slot}: {last_solid_y:?}"
                );
            }
        }
        let cell = |page: &image::RgbaImage, slot: u32| {
            image::imageops::crop_imm(page, slot % 16 * 192, slot / 16 * 208, 192, 208).to_image()
        };
        assert_eq!(cell(&image, 0), cell(&image, 242));
        let codex = manifest
            .forms
            .iter()
            .find(|form| form.id == "codex")
            .unwrap();
        assert_eq!(codex.image, "codex-idle.png");
        assert_eq!(
            asset("builtin", "codex").unwrap(),
            format!(
                "data:image/png;base64,{}",
                STANDARD.encode(codex_idle_bytes)
            )
        );
        let visible_cell = |page: &image::RgbaImage, slot| {
            let mut frame = cell(page, slot);
            // Lossless WebP may store arbitrary RGB in pixels with zero alpha.
            for pixel in frame.pixels_mut().filter(|pixel| pixel.0[3] == 0) {
                pixel.0 = [0; 4];
            }
            frame
        };
        let claude = manifest
            .forms
            .iter()
            .find(|form| form.id == "claude")
            .unwrap();
        assert_eq!(claude.image, "claude-idle.webp");
        let pages: BTreeMap<_, _> = [codex, claude]
            .into_iter()
            .flat_map(asset_names)
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .map(|name| {
                let page = decode(&image_bytes(&dir.join(name)).unwrap())
                    .unwrap()
                    .to_rgba8();
                (name, page)
            })
            .collect();
        let poses = BTreeMap::from([
            ("default", visible_cell(&image, 0)),
            ("codex", visible_cell(&codex_idle, 0)),
            ("claude", visible_cell(&pages[claude.image.as_str()], 0)),
        ]);
        for name in asset_names(claude) {
            assert!(
                asset_page("builtin", "claude", Some(name))
                    .unwrap()
                    .starts_with("data:image/webp;base64,"),
                "{name} is unavailable to the desktop renderer"
            );
        }
        let bound_clip = |form_id: &str, key: &str| {
            let current = manifest
                .forms
                .iter()
                .find(|form| form.id == form_id)
                .unwrap();
            let clip = &current.clips[key];
            let page = &pages[clip.image.as_deref().unwrap_or(&current.image)];
            let start = clip.row * current.columns + clip.column;
            (
                visible_cell(page, start),
                visible_cell(page, start + clip.frames - 1),
            )
        };
        let claude_pose = &poses["claude"];
        assert!(bound_clip("claude", "idle") == (claude_pose.clone(), claude_pose.clone()));
        let idle_page = &pages[claude.image.as_str()];
        let idle = &claude.clips["idle"];
        let start = idle.row * claude.columns + idle.column;
        let last = start + idle.frames - 1;
        assert_eq!(idle.frames, 243);
        for (key, count) in [
            ("idle", 243),
            ("sleeping-enter", 63),
            ("sleeping", 123),
            ("sleeping-exit", 63),
        ] {
            let clip = &claude.clips[key];
            assert_eq!(clip.frames, count);
            assert_eq!(clip.fps, 24.0);
            let page = &pages[clip.image.as_deref().unwrap_or(&claude.image)];
            let first = clip.row * claude.columns + clip.column;
            let base = visible_cell(page, first);
            // Hair and clothing must retain silhouette motion outside the face.
            assert!(
                (1..count).step_by(5).any(|offset| {
                    let frame = visible_cell(page, first + offset);
                    (90..180).any(|y| {
                        (0..frame.width())
                            .filter(|&x| {
                                base.get_pixel(x, y)[3].abs_diff(frame.get_pixel(x, y)[3]) > 80
                            })
                            .count()
                            >= 2
                    })
                }),
                "Claude {key} lost body motion"
            );
        }
        for slot in [start + 1, start + 2, last - 2, last - 1] {
            let neighbor = visible_cell(idle_page, slot);
            let (change, samples) = claude_pose
                .pixels()
                .zip(neighbor.pixels())
                .filter(|(a, b)| a[3].max(b[3]) > 5)
                .fold((0_u64, 0_u64), |(change, samples), (a, b)| {
                    let rgb = (0..3)
                        .map(|i| {
                            let left = u32::from(a[i]) * u32::from(a[3]);
                            let right = u32::from(b[i]) * u32::from(b[3]);
                            u64::from(left.abs_diff(right))
                        })
                        .sum::<u64>();
                    let alpha = u64::from(a[3].abs_diff(b[3])) * 255;
                    (change + rgb + alpha, samples + 4)
                });
            let mean = change as f64 / (255 * samples) as f64;
            assert!(
                mean < 2.5,
                "Claude idle frame {slot} flashes at the loop join: {mean}"
            );
        }
        for form_id in ["codex", "claude"] {
            let pose = &poses[form_id];
            for state in [
                "thinking",
                "working",
                "waiting-permission",
                "error",
                "sleeping",
            ] {
                let (first, last) = bound_clip(form_id, state);
                assert!(
                    first == last,
                    "{form_id} {state} loop must meet at the same pose"
                );
                assert!(
                    bound_clip(form_id, &format!("{state}-enter")) == (pose.clone(), first.clone()),
                    "{form_id} {state} entry must meet the held pose"
                );
                assert!(
                    bound_clip(form_id, &format!("{state}-exit")) == (first, pose.clone()),
                    "{form_id} {state} exit must end in idle"
                );
            }
            for state in ["notification", "done"] {
                assert!(
                    bound_clip(form_id, state) == (pose.clone(), pose.clone()),
                    "{form_id} {state} must start and end in idle"
                );
            }
        }
        for source in ["default", "codex", "claude"] {
            for target in ["default", "codex", "claude"]
                .into_iter()
                .filter(|target| *target != source)
            {
                assert!(
                    bound_clip(source, &format!("form-to-{target}"))
                        == (poses[source].clone(), poses[target].clone()),
                    "{source} to {target} must join both forms' idle poses"
                );
            }
        }
        assert!(
            asset_page("builtin", "default", Some("costume-change.webp"))
                .unwrap()
                .starts_with("data:image/webp;base64,")
        );
        assert_eq!(cell(&image, 0), cell(&thinking, 0));
        assert_eq!(cell(&image, 0), cell(&thinking, 209));
        assert_eq!(cell(&thinking, 60), cell(&thinking, 179));
        assert_eq!(cell(&image, 0), cell(&image, 245));
        assert_eq!(cell(&image, 269), cell(&thinking, 210));
        assert_eq!(cell(&image, 0), cell(&thinking, 245));
        for slot in [0, 124] {
            assert_eq!(cell(&image, 0), cell(&sleeping, slot));
        }
        for slot in [16, 107, 108] {
            assert_eq!(cell(&sleeping, 17), cell(&sleeping, slot));
        }
        for slot in [0, 66] {
            assert_eq!(cell(&image, 0), cell(&error, slot));
        }
        for slot in [32, 34] {
            assert_eq!(cell(&error, 33), cell(&error, slot));
        }
        let lower_body = |page: &image::RgbaImage, slot, top| {
            image::imageops::crop_imm(&cell(page, slot), 0, top, 192, 208 - top).to_image()
        };
        for (page, slots, top) in [
            (&image, 245..270, 136),
            (&thinking, 210..246, 136),
            (&sleeping, 0..125, 136),
            (&error, 0..67, 156),
        ] {
            let planted = lower_body(&image, 0, top);
            for slot in slots {
                assert_eq!(lower_body(page, slot, top), planted);
            }
        }
        assert_eq!(cell(&image, 0), cell(&working, 0));
        assert_eq!(cell(&image, 0), cell(&working, 153));
        assert_eq!(cell(&working, 36), cell(&working, 123));
        for slot in [0, 145, 146, 211] {
            assert_eq!(cell(&image, 0), cell(&attention, slot));
        }
        for slot in [36, 121, 122] {
            assert_eq!(cell(&attention, 37), cell(&attention, slot));
        }
        assert_eq!(cell(&attention, 168), cell(&attention, 169));
        let row_width = |frame: &image::RgbaImage, y| {
            let mut opaque = (0..frame.width()).filter(|&x| frame.get_pixel(x, y).0[3] >= 128);
            let first = opaque.next().expect("width calibration row is empty");
            opaque.next_back().unwrap_or(first) - first + 1
        };
        let neutral = cell(&image, 0);
        // Head and trouser rows avoid the moving sleeves and hands.
        for (state, page, slots, rows) in [
            ("working", &working, 0..154, [45, 150, 157, 169, 178, 181]),
            (
                "notification",
                &attention,
                146..212,
                [40, 45, 70, 150, 178, 181],
            ),
        ] {
            for slot in slots {
                let frame = cell(page, slot);
                for y in rows {
                    assert!(
                        row_width(&frame, y).abs_diff(row_width(&neutral, y)) <= 1,
                        "{state} slot {slot} changes the neutral width at row {y}"
                    );
                }
            }
        }
        for (page, padding) in [
            (&image, 270..272),
            (&codex_idle, 243..256),
            (&thinking, 246..256),
            (&attention, 212..224),
            (&sleeping, 125..128),
            (&error, 67..80),
        ] {
            for slot in padding {
                assert!(cell(page, slot).pixels().all(|pixel| pixel.0 == [0; 4]));
            }
        }
        assert!(asset("builtin", "missing-form").is_err());
        assert!(asset_page("builtin", "default", Some("../thinking.png")).is_err());
        assert!(asset_page("builtin", "default", Some("missing.png")).is_err());
    }

    #[test]
    fn legacy_clips_default_to_column_zero_and_wrapped_ranges_are_checked() {
        let clip: Clip =
            serde_json::from_str(r#"{"row":7,"frames":6,"fps":10,"looping":true}"#).unwrap();
        assert_eq!(clip.column, 0);
        assert!(clip.image.is_none());
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/builtin");
        let manifest = builtin();
        let form = &manifest.forms[0];
        let (_, height) = image::image_dimensions(dir.join(&form.image)).unwrap();
        let capacity = height / form.cell_height * form.columns;
        for (column, frames) in [(form.columns, 1), (0, capacity + 1), (0, 1025)] {
            let mut manifest = builtin();
            let idle = manifest.forms[0].clips.get_mut("idle").unwrap();
            idle.column = column;
            idle.frames = frames;
            assert!(validate(&manifest, &dir, None).is_err());
        }
        for name in ["../thinking.png", "missing.png"] {
            let mut manifest = builtin();
            manifest.forms[0].clips.get_mut("thinking").unwrap().image = Some(name.into());
            assert!(validate(&manifest, &dir, None).is_err());
        }
        let mut manifest = builtin();
        manifest.forms[0].clips.get_mut("thinking").unwrap().frames = 300;
        assert!(validate(&manifest, &dir, None).is_err());
    }

    fn sheet(rows: u32) -> image::DynamicImage {
        let mut pixels = image::RgbaImage::new(1536, rows * 208);
        for row in 0..rows {
            for col in 0..[6, 8, 8, 4, 5, 8, 6, 6, 6, 8, 8][row as usize] {
                pixels.put_pixel(
                    col * 192 + 96,
                    row * 208 + 104,
                    image::Rgba([100, 120, 150, 255]),
                );
            }
        }
        image::DynamicImage::ImageRgba8(pixels)
    }
    #[test]
    fn codex_v1_and_v2_structural_layouts_are_supported() {
        assert!(validate_codex_sheet(&sheet(9)).is_ok());
        assert!(validate_codex_sheet(&sheet(11)).is_ok());
    }
    #[test]
    fn unknown_layout_blank_frames_and_used_padding_are_rejected() {
        assert!(validate_codex_sheet(&sheet(10)).is_err());
        assert!(validate_codex_sheet(&image::DynamicImage::new_rgba8(1536, 1872)).is_err());
        let mut invalid = sheet(9).into_rgba8();
        invalid.put_pixel(7 * 192, 0, image::Rgba([0, 0, 0, 255]));
        assert!(validate_codex_sheet(&image::DynamicImage::ImageRgba8(invalid)).is_err());
    }
    #[test]
    fn corrupt_images_and_traversal_ids_are_rejected() {
        assert!(decode(b"not an image").is_err());
        for id in ["../other", "C:/other", "", "one/two", "one\\two"] {
            assert!(!valid_id(id));
        }
    }
}

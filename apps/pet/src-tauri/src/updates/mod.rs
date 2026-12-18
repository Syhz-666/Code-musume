mod feed;
use crate::uninstall::Confirmation;
use code_musume_hook::runtime::{atomic_write, config_dir};
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    automatic: bool,
    checked_at: u64,
    #[serde(default)]
    failed: bool,
    // A hint for the badge after a restart. Download identities are never read from disk.
    available: Option<String>,
}
impl Default for Preferences {
    fn default() -> Self {
        Self {
            automatic: true,
            checked_at: 0,
            failed: false,
            available: None,
        }
    }
}
impl Preferences {
    fn due(&self, now: u64) -> bool {
        self.automatic
            && (self.checked_at == 0 || now < self.checked_at || now - self.checked_at >= 86400)
    }
    fn save(&self, path: &std::path::Path) -> Result<(), String> {
        atomic_write(path, &serde_json::to_vec(self).unwrap())
            .map_err(|_| "无法保存更新偏好".into())
    }
}

#[derive(Default)]
struct State {
    prefs: Preferences,
    offer: Option<feed::Offer>,
    busy: &'static str,
    error: Option<String>,
}
struct Updates {
    file: PathBuf,
    state: Mutex<State>,
    supported: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    automatic: bool,
    checked_at: u64,
    available: Option<String>,
    preview: bool,
    supported: bool,
    size: Option<u64>,
    busy: &'static str,
    error: Option<String>,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
fn settings(window: &WebviewWindow) -> Result<(), String> {
    if window.label() != "settings" {
        return Err("只能从设置页操作更新".into());
    }
    Ok(())
}
fn changed(app: &AppHandle) {
    let _ = app.emit_to("settings", "update-status-changed", ());
}

fn supported_install() -> bool {
    if cfg!(any(not(windows), debug_assertions, test, feature = "e2e"))
        || std::env::var_os("CODE_MUSUME_DATA_DIR").is_some()
        || std::env::var_os("CODE_MUSUME_CONFIG_DIR").is_some()
    {
        return false;
    }
    std::env::current_exe().is_ok_and(|exe| {
        exe.file_name().is_some_and(|name| name == "pet.exe")
            && exe.with_file_name("uninstall.exe").is_file()
            && exe.with_file_name("code-musume-hook.exe").is_file()
    })
}

pub fn start(app: &AppHandle) {
    let supported = supported_install();
    let file = config_dir().join("updates.json");
    let mut prefs = if supported {
        std::fs::read(&file)
            .ok()
            .and_then(|b| serde_json::from_slice::<Preferences>(&b).ok())
            .unwrap_or_default()
    } else {
        Preferences {
            automatic: false,
            ..Default::default()
        }
    };
    if let Some(v) = &prefs.available {
        if !semver::Version::parse(v)
            .is_ok_and(|v| v > semver::Version::parse(env!("CARGO_PKG_VERSION")).unwrap())
        {
            prefs.available = None;
        }
    }
    app.manage(Updates {
        file,
        state: Mutex::new(State {
            error: prefs
                .failed
                .then(|| "上次检查未成功，请重新检查".to_owned()),
            prefs,
            ..Default::default()
        }),
        supported,
    });
    if supported {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_secs(30)).await;
            loop {
                let _ = check(&app, true).await;
                tokio::time::sleep(Duration::from_secs(900)).await;
            }
        });
    }
}

#[tauri::command]
pub fn update_status(window: WebviewWindow, app: AppHandle) -> Result<Status, String> {
    settings(&window)?;
    let service = app.state::<Updates>();
    let state = service.state.lock().unwrap();
    Ok(Status {
        automatic: state.prefs.automatic,
        checked_at: state.prefs.checked_at,
        available: state.prefs.available.clone(),
        preview: state.offer.as_ref().is_some_and(|o| o.preview),
        supported: service.supported,
        size: state.offer.as_ref().map(|o| o.size()),
        busy: state.busy,
        error: state.error.clone(),
    })
}

#[tauri::command]
pub fn set_auto_update(
    window: WebviewWindow,
    app: AppHandle,
    automatic: bool,
) -> Result<(), String> {
    settings(&window)?;
    let service = app.state::<Updates>();
    if !service.supported {
        return Err("仅打包版本可以设置更新".into());
    }
    {
        let mut state = service.state.lock().unwrap();
        if !state.busy.is_empty() {
            return Err("请等待当前操作完成".into());
        }
        let prefs = Preferences {
            automatic,
            ..state.prefs.clone()
        };
        prefs.save(&service.file)?;
        state.prefs = prefs;
    }
    changed(&app);
    if automatic {
        tauri::async_runtime::spawn(async move {
            let _ = check(&app, true).await;
        });
    }
    Ok(())
}

#[tauri::command]
pub async fn check_update(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    settings(&window)?;
    check(&app, false).await
}

async fn check(app: &AppHandle, automatic: bool) -> Result<(), String> {
    let service = app.state::<Updates>();
    if !service.supported {
        return Err("开发和测试环境不请求 GitHub".into());
    }
    {
        let mut state = service.state.lock().unwrap();
        if !state.busy.is_empty() || (automatic && !state.prefs.due(now())) {
            return Ok(());
        }
        state.busy = "checking";
        state.error = None;
    }
    changed(app);
    let result = feed::check().await;
    {
        let mut state = service.state.lock().unwrap();
        state.busy = "";
        state.prefs.checked_at = now();
        state.prefs.failed = result.is_err();
        match result {
            Ok(offer) => {
                state.prefs.available = offer.as_ref().map(|o| o.version.clone());
                state.offer = offer;
            }
            Err(error) => {
                state.offer = None;
                state.error = Some(error);
            }
        }
        if let Err(e) = state.prefs.save(&service.file) {
            state.error = Some(e);
        }
    }
    changed(app);
    Ok(())
}

#[tauri::command]
pub async fn install_update(
    window: WebviewWindow,
    app: AppHandle,
    version: String,
) -> Result<(), String> {
    settings(&window)?;
    let service = app.state::<Updates>();
    if !service.supported {
        return Err("此构建不能执行更新".into());
    }
    let gate = app.state::<Confirmation>();
    let offer = {
        let mut state = service.state.lock().unwrap();
        if !state.busy.is_empty() {
            return Err("更新正在进行".into());
        }
        let offer = state
            .offer
            .clone()
            .filter(|o| o.version == version)
            .ok_or("版本已变化，请重新检查")?;
        gate.start_update()?;
        state.busy = "downloading";
        state.error = None;
        offer
    };
    changed(&app);
    let result = prepare(offer).await;
    if result.is_ok() {
        app.exit(0);
    } else {
        gate.update_failed();
        service.state.lock().unwrap().busy = "";
        changed(&app);
    }
    result
}

async fn prepare(offer: feed::Offer) -> Result<(), String> {
    // Recheck the exact release and both hashes after confirmation (including after a long wait).
    if feed::check().await?.as_ref() != Some(&offer) {
        return Err("发布文件已变化，请重新检查版本".into());
    }
    let stage = tempfile::Builder::new()
        .prefix("code-musume-update-")
        .tempdir()
        .map_err(|_| "无法创建更新目录")?;
    let path = stage.path().join(offer.name());
    let mut file = std::fs::File::create_new(&path).map_err(|_| "无法创建更新文件")?;
    feed::download(&offer, &mut file).await?;
    file.sync_all().map_err(|_| "写入更新文件失败")?;
    drop(file);
    tauri::async_runtime::spawn_blocking(move || handoff(stage, path, offer))
        .await
        .map_err(|_| "无法启动更新助手")?
}

#[cfg(all(windows, not(any(test, feature = "e2e"))))]
fn handoff(stage: tempfile::TempDir, path: PathBuf, offer: feed::Offer) -> Result<(), String> {
    let script = concat!(
        include_str!("../../windows/package.ps1"),
        include_str!("../../windows/update.ps1"),
        "\nStart-CodeMusumeUpdate\n"
    );
    crate::maintenance::handoff(
        script,
        &[
            ("CODE_MUSUME_UPDATE_FILE", path.as_os_str()),
            ("CODE_MUSUME_UPDATE_VERSION", offer.version.as_ref()),
            ("CODE_MUSUME_UPDATE_HASH", offer.digest().as_ref()),
        ],
        || Ok(()),
    )?;
    // The worker owns this file until the installer exits.
    let _ = stage.keep();
    Ok(())
}
#[cfg(any(not(windows), test, feature = "e2e"))]
fn handoff(_: tempfile::TempDir, _: PathBuf, _: feed::Offer) -> Result<(), String> {
    Err("测试或非 Windows 环境禁止安装".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn check_frequency_and_opt_out_survive_restart() {
        assert!(!supported_install());
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("updates.json");
        let mut prefs = Preferences::default();
        assert!(prefs.due(1));
        prefs.checked_at = 200;
        assert!(!prefs.due(86599));
        assert!(prefs.due(86600));
        prefs.automatic = false;
        prefs.save(&file).unwrap();
        let after: Preferences = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        assert!(!after.due(100000));
    }
}

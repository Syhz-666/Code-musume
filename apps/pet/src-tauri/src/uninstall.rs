//! A short-lived, single-use confirmation. No paths or script fragments come from IPC.
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, State, WebviewWindow};

#[derive(Default)]
enum Phase {
    #[default]
    Idle,
    Offered(String, Instant),
    Removing,
}

#[derive(Default)]
pub struct Confirmation(Mutex<Phase>);

impl Confirmation {
    fn prepare(&self, label: &str, now: Instant) -> Result<String, String> {
        let mut phase = self.0.lock().unwrap();
        if label != "settings" || matches!(*phase, Phase::Removing) {
            return Err("只能从设置窗口发起一次卸载".into());
        }
        let ticket = uuid::Uuid::new_v4().to_string();
        *phase = Phase::Offered(ticket.clone(), now);
        Ok(ticket)
    }

    fn cancel(&self, label: &str, ticket: &str) {
        let mut phase = self.0.lock().unwrap();
        if label == "settings" && matches!(&*phase, Phase::Offered(id, _) if id == ticket) {
            *phase = Phase::Idle;
        }
    }

    fn take(&self, label: &str, ticket: &str, now: Instant) -> Result<(), String> {
        let mut phase = self.0.lock().unwrap();
        if label != "settings"
            || !matches!(&*phase, Phase::Offered(id, at)
            if ticket == id && now.duration_since(*at) < Duration::from_secs(120))
        {
            return Err("卸载确认已失效，请关闭后重新确认".into());
        }
        *phase = Phase::Removing;
        Ok(())
    }
}

#[tauri::command]
pub fn prepare_uninstall(
    window: WebviewWindow,
    state: State<'_, Confirmation>,
) -> Result<String, String> {
    if cfg!(debug_assertions) && !cfg!(feature = "e2e") {
        return Err("开发版不执行卸载。请在安装版或便携版中操作。".into());
    }
    state.prepare(window.label(), Instant::now())
}

#[tauri::command]
pub fn cancel_uninstall(window: WebviewWindow, state: State<'_, Confirmation>, ticket: String) {
    state.cancel(window.label(), &ticket);
}

#[tauri::command]
pub async fn confirm_uninstall(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, Confirmation>,
    ticket: String,
) -> Result<(), String> {
    state.take(window.label(), &ticket, Instant::now())?;
    let result = tauri::async_runtime::spawn_blocking(begin)
        .await
        .map_err(|_| "卸载准备失败，请重试".to_owned())
        .and_then(|r| r);
    if result.is_ok() {
        app.exit(0);
    } else {
        *state.0.lock().unwrap() = Phase::Idle;
    }
    result
}

#[cfg(any(not(windows), test, feature = "e2e"))]
fn begin() -> Result<(), String> {
    Err("测试或非 Windows 环境已阻止实际卸载".into())
}

#[cfg(all(windows, not(any(test, feature = "e2e"))))]
fn begin() -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use code_musume_hook::{installer, runtime};
    use std::{
        env,
        ffi::OsString,
        io::{BufRead, BufReader, Write},
        os::windows::{ffi::OsStringExt, process::CommandExt},
        path::PathBuf,
        process::{Command, Stdio},
        sync::mpsc,
    };
    use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
    if cfg!(debug_assertions)
        || crate::mode() != "release"
        || env::var_os("CODE_MUSUME_DATA_DIR").is_some()
        || env::var_os("CODE_MUSUME_CONFIG_DIR").is_some()
    {
        return Err("开发或自定义数据目录不支持一键卸载".into());
    }
    let exe = env::current_exe().map_err(|_| "找不到程序位置")?;
    let mut buffer = [0u16; 512];
    let len = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if len == 0 || len >= buffer.len() {
        return Err("无法获取系统目录".into());
    }
    let system = PathBuf::from(OsString::from_wide(&buffer[..len]));
    // Only the embedded, fixed source is encoded. Run without a profile or a shell.
    let source = concat!(
        include_str!("../windows/uninstall.ps1"),
        "\nStart-CodeMusumeRemoval\n"
    );
    let command = STANDARD.encode(
        source
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect::<Vec<_>>(),
    );
    let mut child = Command::new(system.join(r"WindowsPowerShell\v1.0\powershell.exe"))
        .current_dir(&system)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-EncodedCommand",
            &command,
        ])
        .env("CODE_MUSUME_PARENT", std::process::id().to_string())
        .creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "无法启动系统卸载助手，未清理数据")?;
    let output = child.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut result = String::new();
        let _ = BufReader::new(output).read_line(&mut result);
        let _ = tx.send(result);
    });
    // The worker has checked the package, registration and paths, but cannot
    // delete anything before receiving our commit message and observing exit.
    let result = (|| -> Result<(), String> {
        let response = rx
            .recv_timeout(Duration::from_secs(30))
            .map_err(|_| "卸载助手检查超时")?;
        match response.trim() {
            "READY" => {}
            "BUSY" => return Err("请先退出其他正在使用同一数据目录的代码娘".into()),
            "UNSAFE" => return Err("检测到非标准路径、链接或损坏的数据，未执行卸载".into()),
            _ => return Err("无法验证安装信息或便携包文件，请检查安装是否完整".into()),
        }
        installer::cleanup(
            &runtime::data_dir(),
            "release",
            &exe.with_file_name("code-musume-hook.exe"),
        )
        .map_err(|_| "接线清理未完成，请检查工作联动和接线记录后重试")?;
        crate::banter_credentials::purge_release_keys()
            .map_err(|_| "接线已移除，密钥清理失败。请检查 Windows 凭据管理器后重试")?;
        child
            .stdin
            .take()
            .unwrap()
            .write_all(b"CONFIRM\r\n")
            .map_err(|_| "接线和密钥已清理，卸载助手未响应，请重试".to_string())
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_a_fresh_explicit_settings_confirmation_can_start_once() {
        let state = Confirmation::default();
        let now = Instant::now();
        assert!(state.prepare("pet", now).is_err());
        assert!(state.take("settings", "", now).is_err());
        let cancelled = state.prepare("settings", now).unwrap();
        state.cancel("settings", &cancelled);
        assert!(state.take("settings", &cancelled, now).is_err());
        let stale = state.prepare("settings", now).unwrap();
        assert!(state
            .take("settings", &stale, now + Duration::from_secs(120))
            .is_err());
        let id = state.prepare("settings", now).unwrap();
        assert!(state.take("settings", &stale, now).is_err());
        assert!(state.take("pet", &id, now).is_err());
        state.take("settings", &id, now).unwrap();
        assert!(state.take("settings", &id, now).is_err());
        assert!(state.prepare("settings", now).is_err());
        assert!(begin().is_err());
    }
}

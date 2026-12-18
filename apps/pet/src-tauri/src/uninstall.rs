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
    Updating,
}

#[derive(Default)]
pub struct Confirmation(Mutex<Phase>);

impl Confirmation {
    pub(crate) fn start_update(&self) -> Result<(), String> {
        let mut phase = self.0.lock().unwrap();
        if matches!(*phase, Phase::Removing | Phase::Updating) {
            return Err("正在更新或卸载，请稍候".into());
        }
        *phase = Phase::Updating;
        Ok(())
    }

    pub(crate) fn update_failed(&self) {
        let mut phase = self.0.lock().unwrap();
        if matches!(*phase, Phase::Updating) {
            *phase = Phase::Idle;
        }
    }

    fn prepare(&self, label: &str, now: Instant) -> Result<String, String> {
        let mut phase = self.0.lock().unwrap();
        if label != "settings" || matches!(*phase, Phase::Removing | Phase::Updating) {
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
        return Err("开发版不执行卸载。请在安装版中操作。".into());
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
    use code_musume_hook::{installer, runtime};
    use std::env;
    if cfg!(debug_assertions)
        || crate::mode() != "release"
        || env::var_os("CODE_MUSUME_DATA_DIR").is_some()
        || env::var_os("CODE_MUSUME_CONFIG_DIR").is_some()
    {
        return Err("开发或自定义数据目录不支持一键卸载".into());
    }
    let exe = env::current_exe().map_err(|_| "找不到程序位置")?;
    let source = concat!(
        include_str!("../windows/package.ps1"),
        include_str!("../windows/uninstall.ps1"),
        "\nStart-CodeMusumeRemoval\n"
    );
    crate::maintenance::handoff(source, &[], || {
        installer::cleanup(
            &runtime::data_dir(),
            "release",
            &exe.with_file_name("code-musume-hook.exe"),
        )
        .map_err(|_| "接线清理未完成，请检查工作联动和接线记录后重试")?;
        crate::banter_credentials::purge_release_keys()
            .map_err(|_| "接线已移除，密钥清理失败。请检查 Windows 凭据管理器后重试")?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn update_and_removal_are_exclusive() {
        let state = Confirmation::default();
        let now = Instant::now();
        let old = state.prepare("settings", now).unwrap();
        state.start_update().unwrap();
        assert!(state.prepare("settings", now).is_err());
        assert!(state.take("settings", &old, now).is_err());
        assert!(state.start_update().is_err());
        state.update_failed();
        assert!(state.take("settings", &old, now).is_err());
        let ticket = state.prepare("settings", now).unwrap();
        state.take("settings", &ticket, now).unwrap();
        assert!(state.start_update().is_err());
    }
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

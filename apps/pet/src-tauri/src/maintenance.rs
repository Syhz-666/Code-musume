pub fn handoff(
    source: &'static str,
    vars: &[(&str, &std::ffi::OsStr)],
    prepare: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};

    use std::{
        ffi::OsString,
        io::{BufRead, BufReader, Write},
        os::windows::{ffi::OsStringExt, process::CommandExt},
        path::PathBuf,
        process::{Command, Stdio},
        sync::mpsc,
    };
    use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
    let mut buffer = [0u16; 512];
    let len = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if len == 0 || len >= buffer.len() {
        return Err("无法获取系统目录".into());
    }
    let system = PathBuf::from(OsString::from_wide(&buffer[..len]));
    // Only the embedded, fixed source is encoded. Run without a profile or a shell.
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
        .envs(vars.iter().copied())
        .env("CODE_MUSUME_PARENT", std::process::id().to_string())
        .creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "无法启动系统维护助手，未修改程序")?;
    let output = child.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut result = String::new();
        let _ = BufReader::new(output).read_line(&mut result);
        let _ = tx.send(result);
    });
    let result = (|| -> Result<(), String> {
        let response = rx
            .recv_timeout(std::time::Duration::from_secs(30))
            .map_err(|_| "维护助手检查超时")?;
        match response.trim() {
            "READY" => {}
            "BUSY" => return Err("请先退出其他正在使用同一数据目录的代码娘".into()),
            "UNSAFE" => return Err("检测到非标准路径、链接或损坏的数据，未修改程序".into()),
            _ => return Err("无法验证安装信息，请检查安装是否完整".into()),
        }
        prepare()?;
        child
            .stdin
            .take()
            .unwrap()
            .write_all(b"CONFIRM\r\n")
            .map_err(|_| "维护助手未响应，请检查设置后重试".to_string())
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

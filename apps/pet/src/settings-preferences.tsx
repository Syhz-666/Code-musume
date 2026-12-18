import type { Config } from "@code-musume/protocol";
import { isTauri } from "./bridge";
import { Icon } from "./settings-art";
import { Uninstall } from "./uninstall";

type Props = {
  config: Config;
  setConfig: (config: Config) => void;
  busy: boolean;
  save: () => Promise<void>;
};
export function Preferences({ config, setConfig, busy, save }: Props) {
  return (
    <>
      <section className="panel preference-list">
        {(
          [
            ["ghost", "点击穿透", "点击桌宠可直接操作下方窗口，在托盘可切回。"],
            ["reducedMotion", "减少动画", "使用静帧，保留工作状态与提示。"],
            ["fullscreenHide", "全屏时让位", "游戏或演示全屏时自动隐藏。"],
            ["autostart", "开机启动", "登录 Windows 后启动代码娘。"],
            ["userHidden", "暂时隐藏", "可从托盘重新显示。"],
          ] as const
        ).map(([key, title, description]) => (
          <label className="toggle-row" key={key}>
            <Icon name={key} />
            <span>
              <strong>{title}</strong>
              <small>{description}</small>
            </span>
            <input
              type="checkbox"
              checked={config[key]}
              data-testid={`preference-${key}`}
              onChange={(e) => setConfig({ ...config, [key]: e.target.checked })}
            />
          </label>
        ))}
        <label className="toggle-row">
          <Icon name="monitor" />
          <strong>动画显示方式</strong>
          <select
            value={config.renderer}
            data-testid="renderer-select"
            onChange={(e) => setConfig({ ...config, renderer: e.target.value })}
          >
            <option value="pixi">标准</option>
            <option value="dom">兼容模式</option>
          </select>
        </label>
      </section>
      <div className="save-row">
        <Uninstall busy={busy} />
        <button type="button" disabled={busy || !isTauri()} onClick={() => void save()}>
          保存使用偏好
        </button>
      </div>
    </>
  );
}

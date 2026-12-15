import { type Agent, type Projection, STATE_LABELS } from "@code-musume/protocol";
import type { ReactNode } from "react";
import avatar from "../assets/branding/avatar.png";
import banner from "../assets/branding/settings-desk.png";
import { version } from "../src-tauri/tauri.conf.json";

import { isTauri } from "./bridge";
import { Icon, SidebarSky } from "./settings-art";

export const agentNames: Record<Agent, string> = {
  "claude-code": "Claude Code",
  codex: "Codex 桌面",
};

const pages = {
  connect: ["工作联动", "连接你的工作"],
  character: ["角色与形态", "一个角色，不同面貌"],
  banter: ["碎碎念", "碎碎念"],
  preferences: ["使用偏好", "让她适合你的桌面"],
  diagnostics: ["诊断", "检查工作联动"],
} as const;
export type Page = keyof typeof pages;

type Props = {
  projection: Projection;
  tab: Page;
  onSelect: (tab: Page) => void;
  onQuit: () => void;
  children: ReactNode;
};

export function SettingsLayout({ projection: p, tab, onSelect, onQuit, children }: Props) {
  const status = (
    <span className={`live-status ${p.state}`}>
      <span className="state-dot" />
      {p.dominantAgent && <span>{agentNames[p.dominantAgent]} · </span>}
      {STATE_LABELS[p.state]}
    </span>
  );
  return (
    <main
      className="settings-shell"
      data-testid="settings"
      data-state={p.state}
      data-pending={p.pendingCount}
    >
      <aside className="sidebar">
        <div className="brand">
          <img width={50} height={50} src={avatar} alt="" />
          <div>
            <h1>代码娘</h1>
            <span>CODE MUSUME</span>
          </div>
        </div>
        <nav aria-label="设置分类">
          {(Object.keys(pages) as Page[]).map((id) => (
            <button
              type="button"
              key={id}
              data-testid={`tab-${id}`}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => {
                if (tab === id) return;
                onSelect(id);
              }}
            >
              <Icon name={id} size={21} />
              {pages[id][0]}
              {tab === id && <span aria-hidden="true" className="nav-star" />}
            </button>
          ))}
        </nav>
        <SidebarSky />
        <div className="sidebar-base">
          <button
            type="button"
            className="exit-app"
            data-testid="exit-app"
            disabled={!isTauri()}
            onClick={onQuit}
          >
            <Icon name="power" size={17} />
            退出代码娘
          </button>
          <small>v{version}</small>
        </div>
      </aside>
      <div className="workspace" key={tab}>
        <div className="page">
          {tab === "connect" ? (
            <header className="hero">
              <img src={banner} alt="" />
              <div className="hero-text">
                {status}
                <h2>
                  {pages[tab][1]}
                  <Icon name="heart" size={23} />
                </h2>
                <div className="counts">
                  <span>
                    <Icon name="sessions" size={16} />
                    {p.activeSessions} 个会话
                  </span>
                  <span>
                    <Icon name="clock" size={16} />
                    {p.pendingCount} 项待处理
                  </span>
                </div>
              </div>
            </header>
          ) : (
            <header className="page-heading">
              <h2>{pages[tab][1]}</h2>
              {status}
            </header>
          )}

          {children}
        </div>
      </div>
    </main>
  );
}

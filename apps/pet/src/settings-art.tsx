import type { Agent } from "@code-musume/protocol";

const lines = {
  connect:
    "M9.5 14.5l5-5m-4.2-2.7 2.1-2.1a5 5 0 0 1 7 7l-2.1 2.1m-3.6 3.4-2.1 2.1a5 5 0 0 1-7-7l2.1-2.1",
  character:
    "M8.5 3.5a3.5 3.5 0 0 0 7 0l2 .5 5 3-2.6 5-2.4-1.1V20a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9.1L4 12 1.5 7l5-3z",
  banter:
    "M5 17c-1.9-1.5-3-3.5-3-5.9C2 6.2 6.5 3 12 3s10 3.2 10 8.1c0 4.8-4.5 8.4-10 8.4q-1.9 0-3.5-.5L4 21z M12 15c-2.7-1.9-4.1-3.2-4.1-4.8A2.2 2.2 0 0 1 12 9.1a2.2 2.2 0 0 1 4.1 1.1c0 1.6-1.4 2.9-4.1 4.8z",
  preferences:
    "M3 6h9m5 0h4M3 12h3m5 0h10M3 18h10m5 0h3M17 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M11 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  diagnostics: "M2 12h5l3.5-9 4 18 3-9H22",
  power: "M12 2v10M6 5.3a9 9 0 1 0 12 0",
  folder:
    "M2 8V6a2 2 0 0 1 2-2h5l2.4 2.5H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm0 2h20",
  sessions:
    "M9 16H8l-4 3v-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v2m-4 3h7a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2v3l-4-3h-3a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z",
  clock: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0 M12 6.5V12l3.5 2",
  right: "m9 5 7 7-7 7",
  shield: "M12 2 3.8 5.2V11c0 5.4 3.8 9 8.2 11 4.4-2 8.2-5.6 8.2-11V5.2zM8.5 12l2.2 2.3 4.8-5",
  plug: "m8 7 9 9m-2-14-4 4m11 3-4 4M10 5l9 9-3.5 3.5a6.4 6.4 0 0 1-9-9zM6.5 17.5 2 22",
  sparkle: "M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9zm9-2v6m-3-3h6",
  refresh: "M3 10a9 9 0 0 1 15.8-4l2.2 3M21 3v6h-6m6 5a9 9 0 0 1-15.8 4L3 15m0 6v-6h6",
  ghost: "M4 3l6 17 2-7 7-2zM14 14l6 6",
  reducedMotion: "M12 2l2.9 6.5 7.1.9-5.2 4.9 1.3 7-6.1-3.6-6.1 3.6 1.3-7L2 9.4l7.1-.9z",
  fullscreenHide: "M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5",
  autostart: "M12 2v10M6 5.3a9 9 0 1 0 12 0",
  userHidden: "M3 3l18 18m-12-3Q4 16 2 12q1-3 4-5m4-2q7-1 12 7-1 3-3 4m-9-6a3 3 0 0 0 4 4",
  monitor:
    "M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M12 17v4m-4 0h8",
  import: "M12 16V3M7 8l5-5 5 5M3 14v5q0 2 2 2h14q2 0 2-2v-5",
  close: "m6 6 12 12M6 18 18 6",
  heart: "M12 21C8 18 2 13 2 8a5.3 5.3 0 0 1 10-2 5.3 5.3 0 0 1 10 2c0 5-6 10-10 13z",
};
export function Icon({ name, size = 20 }: { name: keyof typeof lines; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={lines[name]} />
    </svg>
  );
}

export function AgentMark({ agent }: { agent: Agent }) {
  return (
    <span className={`agent-mark ${agent}`} aria-hidden="true">
      {agent === "claude-code" ? (
        <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="currentColor">
          <path d="M14 1h3l.4 10L22 2l2.7 1.5-5.2 9.1 8.8-6 1.6 2.8-9.9 5 10.8-1 .2 3-10.6.2 10 4.4-1.6 3-9.3-5.7 6.6 9-3 1.6-5.6-9.3 1.6 11-3.5.4-.3-11.1-4.2 10.2-3-1.6 5.2-9.4-8.4 7.3-2.2-2.8 9-6-10.6 2-.5-3.3L12 15l-10.4-3L3 9l10 4L5.4 5.5 8 3.4l6.3 8.4z" />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          width="32"
          height="32"
          viewBox="0 0 32 32"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 25.5a7 7 0 0 1-4-12.7 10.6 10.6 0 0 1 20.8 0 7 7 0 0 1-3.3 12.7z" />
          <path d="m10.5 13 3.5 3.5-3.5 3.5m6.5 0h4" />
        </svg>
      )}
    </span>
  );
}

export function SidebarSky() {
  return (
    <svg
      className="sky"
      viewBox="0 0 180 200"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      fill="none"
    >
      <path
        d="M-10 106C29 149 88 83 60 75S33 151 110 67"
        stroke="#87bbdb"
        strokeWidth="1.5"
        strokeDasharray="4 5"
        strokeLinecap="round"
      />
      <g stroke="#71add3" strokeWidth="1.5" strokeLinejoin="round">
        <path fill="#fff" d="m81 48 66-25-19 53-19-16-13 9 1-14z" />
        <path fill="#bce7ff" d="m97 55 50-32-41 36-10 10z" />
        <path fill="#ebf8ff" d="m106 59 3 1-13 9z" />
      </g>
      <path
        fill="#f6a3bb"
        d="M37 36q1 9 8 10-7 1-8 10-1-9-8-10 7-1 8-10M141 104q1 7 6 8-5 1-6 8-1-7-6-8 5-1 6-8"
      />
      <path
        fill="#9fcfee"
        d="M70 2q1 8 6 9-5 1-6 9-1-8-6-9 5-1 6-9M160 62q1 6 5 7-4 1-5 7-1-6-5-7 4-1 5-7M69 128q.5 7 6 8-5 1-6 8-1-7-6-8 5-1 6-8"
      />
      <path
        fill="#fff"
        opacity=".69"
        d="M0 116Q23 110 32 137Q51 128 65 147Q91 139 101 159Q109 127 139 133Q157 103 180 116V200H0Z"
      />
      <path
        fill="#fff"
        d="M0 154Q20 126 47 162Q74 144 86 173Q105 163 120 174Q124 149 150 152Q154 135 180 133V200H0Z"
      />
    </svg>
  );
}

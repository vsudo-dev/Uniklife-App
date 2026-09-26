"use client";

/**
 * Theme for the web UI package. Tokens come from TrackerConfig.theme and are
 * written as CSS variables on a wrapper, so the module inherits the host's
 * look instead of shipping its own palette. No Tailwind classes, no literal
 * colours anywhere below this file.
 */

import { useEffect, type CSSProperties, type ReactNode } from "react";
import type { ThemeTokens } from "@uniklife/tracker-core";
import { useTrackerConfig } from "@uniklife/tracker-data";

export function themeVars(t: ThemeTokens): CSSProperties {
  return {
    "--tk-bg": t.bg,
    "--tk-surface": t.surface,
    "--tk-surface-alt": t.surfaceAlt,
    "--tk-border": t.border,
    "--tk-text": t.text,
    "--tk-muted": t.textMuted,
    "--tk-primary": t.primary,
    "--tk-primary-text": t.primaryText,
    "--tk-success": t.success,
    "--tk-warning": t.warning,
    "--tk-danger": t.danger,
    "--tk-radius": `${t.radius}px`,
    fontFamily: t.font,
  } as CSSProperties;
}

const CSS = `
.tk{color:var(--tk-text);background:transparent;line-height:1.4}
.tk *{box-sizing:border-box}
.tk-card{background:var(--tk-surface);border:1px solid var(--tk-border);border-radius:18px;padding:16px}
.tk-card+.tk-card{margin-top:12px}
.tk-row{display:flex;align-items:center;gap:10px}
.tk-between{display:flex;align-items:center;justify-content:space-between;gap:10px}
.tk-col{display:flex;flex-direction:column;gap:8px}
.tk-muted{color:var(--tk-muted);font-size:13px}
.tk-h1{font-size:18px;font-weight:600;margin:0;line-height:1.33}
.tk-h2{font-size:16px;font-weight:600;margin:0;line-height:1.375}
.tk-h3{font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--tk-muted);margin:0 0 8px}
.tk-eyebrow{font-size:12px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--tk-muted);margin:0}
.tk-head{display:flex;flex-direction:column;gap:4px}
.tk-section{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 4px 0}
.tk-section>span:first-child{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--tk-muted)}
.tk-section>span:last-child{font-size:13px;color:var(--tk-muted)}
.tk-hero{display:flex;gap:16px;align-items:center}
.tk-hero-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.tk-hero-meta{border-top:1px solid var(--tk-border);padding-top:12px;margin-top:12px;display:flex;flex-direction:column;gap:8px}
.tk-stats{display:flex;gap:12px}
.tk-stat{flex:1;min-width:0}
.tk-stat b{display:block;font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
.tk-stat span{font-size:11px;color:var(--tk-muted)}
.tk-upnext{border-color:var(--tk-primary)}
.tk-callout{background:var(--tk-surface-alt);border-radius:12px;padding:12px}
.tk-task{display:flex;gap:10px;align-items:flex-start}
.tk-task-dot{width:22px;height:22px;border-radius:999px;background:var(--tk-surface-alt);display:flex;align-items:center;justify-content:center;color:var(--tk-primary);font-size:12px;font-weight:700;flex:none}
.tk-timeline{display:flex;flex-direction:column;gap:8px}
.tk-trow{display:flex;align-items:center;gap:12px;width:100%;text-align:left;border:1px solid var(--tk-border);border-radius:18px;padding:12px 16px;background:var(--tk-surface);cursor:pointer;font:inherit;color:inherit}
.tk-trow[data-active="true"]{border-color:var(--tk-primary)}
.tk-trow[data-state="locked"]{opacity:.55;cursor:default}
.tk-tnode{width:36px;height:36px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;color:#fff;background:var(--tk-primary);flex:none}
.tk-tnode[data-state="approved"]{background:var(--tk-success)}
.tk-tnode[data-state="pending"]{background:var(--tk-warning)}
.tk-tnode[data-state="rejected"]{background:var(--tk-danger)}
.tk-tnode[data-state="locked"]{background:var(--tk-surface-alt);color:var(--tk-muted)}
.tk-weekrows{display:flex;flex-direction:column;gap:10px}
.tk-weekrow{border:1px solid var(--tk-border);border-radius:18px;padding:12px 16px;background:var(--tk-surface);display:flex;flex-direction:column;gap:10px}
.tk-weekrow[data-active="true"]{border-color:var(--tk-primary)}
.tk-daycells{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}
.tk-daycell{min-height:48px;border-radius:12px;border:1px solid var(--tk-border);background:var(--tk-surface-alt);color:var(--tk-muted);font-size:12px;font-weight:600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer}
.tk-daycell[data-state="complete"]{background:color-mix(in srgb,var(--tk-success) 12%,var(--tk-surface));border-color:var(--tk-success);color:var(--tk-text)}
.tk-daycell[data-state="today"]{background:var(--tk-primary);border-color:var(--tk-primary);color:#fff}
.tk-daycell[data-state="exempt"]{background:color-mix(in srgb,var(--tk-warning) 12%,var(--tk-surface));border-color:var(--tk-warning)}
.tk-daycell[data-state="future"]{opacity:.45;cursor:default}
.tk-rank{display:flex;align-items:center;gap:12px}
.tk-rank-badge{width:32px;height:32px;border-radius:10px;background:var(--tk-surface-alt);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:var(--tk-muted);flex:none;font-variant-numeric:tabular-nums}
.tk-rank-score{margin-left:auto;text-align:right}
.tk-rank-score b{display:block;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}
.tk-rank-score span{font-size:9px;font-weight:700;letter-spacing:.04em;color:var(--tk-muted)}
.tk-avatar-initial{width:40px;height:40px;border-radius:999px;background:var(--tk-surface-alt);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;color:var(--tk-muted);flex:none}
.tk-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--tk-border);background:var(--tk-surface);color:var(--tk-text);border-radius:calc(var(--tk-radius) - 4px);padding:8px 14px;font-size:14px;font-weight:500;cursor:pointer;min-height:38px}
.tk-btn:hover{background:var(--tk-surface-alt)}
.tk-btn:disabled{opacity:.5;cursor:default}
.tk-btn-primary{background:var(--tk-primary);color:var(--tk-primary-text);border-color:var(--tk-primary)}
.tk-btn-primary:hover{filter:brightness(.95);background:var(--tk-primary)}
.tk-btn-danger{color:var(--tk-danger);border-color:var(--tk-danger)}
.tk-btn-sm{padding:4px 10px;min-height:30px;font-size:13px}
.tk-btn-icon{width:38px;padding:0}
.tk-input,.tk-textarea,.tk-select{width:100%;border:1px solid var(--tk-border);background:var(--tk-bg);color:var(--tk-text);border-radius:calc(var(--tk-radius) - 4px);padding:9px 12px;font:inherit;font-size:14px}
.tk-textarea{min-height:96px;resize:vertical}
.tk-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--tk-border);color:var(--tk-muted)}
.tk-badge-success{color:var(--tk-success);border-color:var(--tk-success)}
.tk-badge-warning{color:var(--tk-warning);border-color:var(--tk-warning)}
.tk-badge-danger{color:var(--tk-danger);border-color:var(--tk-danger)}
.tk-badge-primary{color:var(--tk-primary);border-color:var(--tk-primary)}
.tk-habit{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--tk-border)}
.tk-habit:first-of-type{border-top:0}
.tk-check{width:26px;height:26px;border-radius:8px;border:2px solid var(--tk-border);display:inline-flex;align-items:center;justify-content:center;background:var(--tk-bg);cursor:pointer;flex:none;transition:transform .18s ease,background .18s ease,border-color .18s ease}
.tk-check[data-on="true"]{background:var(--tk-success);border-color:var(--tk-success);color:#fff;transform:scale(1.08)}
.tk-check[data-auto="true"]{cursor:default}
.tk-water{display:flex;gap:6px;flex-wrap:wrap}
.tk-glass{width:28px;height:36px;border-radius:6px 6px 10px 10px;border:2px solid var(--tk-border);background:var(--tk-bg);cursor:pointer;transition:background .25s ease,border-color .25s ease,transform .15s ease;position:relative;overflow:hidden}
.tk-glass[data-on="true"]{background:linear-gradient(#7dd3fc,var(--tk-primary));border-color:var(--tk-primary);transform:translateY(-2px)}
.tk-pages{display:flex;flex-wrap:wrap;gap:6px}
.tk-page{width:36px;height:46px;border-radius:6px;border:2px solid var(--tk-border);background:var(--tk-bg);color:var(--tk-muted);font-size:11px;font-weight:700;cursor:pointer;transition:transform .15s ease,background .2s ease,border-color .2s ease}
.tk-page[data-on="true"]{background:#8B5CF6;border-color:#8B5CF6;color:#fff;transform:rotate(-4deg)}
.tk-bar{height:8px;border-radius:999px;background:var(--tk-surface-alt);overflow:hidden}
.tk-bar>i{display:block;height:100%;background:var(--tk-primary)}
.tk-overlay{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:60;display:flex;align-items:flex-end;justify-content:center}
@media (min-width:640px){.tk-overlay{align-items:center}}
.tk-sheet{background:var(--tk-surface);color:var(--tk-text);width:100%;max-width:560px;max-height:92vh;overflow:auto;border-radius:var(--tk-radius) var(--tk-radius) 0 0;padding:20px}
@media (min-width:640px){.tk-sheet{border-radius:var(--tk-radius)}}
.tk-files{display:flex;gap:8px;flex-wrap:wrap}
.tk-file{width:84px;height:84px;border-radius:10px;border:1px solid var(--tk-border);background:var(--tk-surface-alt);overflow:hidden;position:relative;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--tk-muted);text-align:center;padding:4px}
.tk-file img,.tk-file video{width:100%;height:100%;object-fit:cover}
.tk-file button{position:absolute;top:2px;right:2px;border:0;background:rgba(0,0,0,.6);color:#fff;border-radius:999px;width:20px;height:20px;cursor:pointer;font-size:12px}
.tk-tabs{display:flex;gap:4px;border-bottom:1px solid var(--tk-border);margin-bottom:12px}
.tk-tab{padding:8px 12px;border:0;background:transparent;color:var(--tk-muted);font:inherit;font-weight:500;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}
.tk-tab[data-on="true"]{color:var(--tk-primary);border-bottom-color:var(--tk-primary)}
.tk-ring{position:relative;width:96px;height:96px;flex:none}
.tk-ring svg{transform:rotate(-90deg)}
.tk-ring span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px}
.tk-list-item{display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--tk-border)}
.tk-list-item:first-child{border-top:0}
.tk-avatar{width:36px;height:36px;border-radius:999px;background:var(--tk-surface-alt);object-fit:cover;flex:none}
.tk-error{color:var(--tk-danger);font-size:13px}
.tk-empty{padding:32px 16px;text-align:center;color:var(--tk-muted)}
.tk-pagehead{display:flex;flex-direction:column;gap:4px}
.tk-pagehead p{margin:0}
.tk-weeks{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}
.tk-quote{background:var(--tk-surface-alt);border-radius:12px;padding:12px;white-space:pre-wrap}
.tk-search{max-width:320px;margin:8px 0}
.tk-review{display:flex;flex-direction:column;gap:10px;padding:16px 0;border-top:1px solid var(--tk-border)}
.tk-review:first-child{border-top:0}
.tk-files-lg .tk-file{width:120px;height:120px}
.tk-fieldgroup{display:flex;flex-direction:column;gap:10px;padding-top:4px}
.tk-fieldgroup h3{margin:0}
`;

let injected = false;
function useStyles() {
  useEffect(() => {
    if (injected || typeof document === "undefined") return;
    const el = document.createElement("style");
    el.setAttribute("data-tracker-ui", "");
    el.textContent = CSS;
    document.head.appendChild(el);
    injected = true;
  }, []);
}

/** Wrap every module screen. Adds the token variables and the stylesheet. */
export function TrackerTheme({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  const { theme } = useTrackerConfig();
  useStyles();
  return (
    <div className="tk" style={{ ...themeVars(theme), ...style }}>
      {children}
    </div>
  );
}

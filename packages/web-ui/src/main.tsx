import React from "react";
import { createRoot } from "react-dom/client";
import { DEFAULT_FEATURE_FLAGS, type FeatureFlags } from "@interview-app/core";
import { App, type AppMountConfig } from "./App";
import appCss from "./styles/app.css?inline";

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value.toLowerCase() === "true" || value === "1";
}

function readConfigFromElement(el: HTMLElement): AppMountConfig {
  const ds = el.dataset;
  const flags: FeatureFlags = {
    allowEdit: parseBool(ds.allowEdit, DEFAULT_FEATURE_FLAGS.allowEdit),
    allowBulkImport: parseBool(
      ds.allowBulkImport,
      DEFAULT_FEATURE_FLAGS.allowBulkImport
    ),
    allowShare: parseBool(ds.allowShare, DEFAULT_FEATURE_FLAGS.allowShare),
    allowExport: parseBool(ds.allowExport, DEFAULT_FEATURE_FLAGS.allowExport),
    allowAiCopy: parseBool(ds.allowAiCopy, DEFAULT_FEATURE_FLAGS.allowAiCopy),
    defaultThinkingSec: Number(ds.defaultThinkingSec ?? 0) || 0,
  };

  const presetKey = ds.preset || "default";
  return {
    flags,
    presetUrl: ds.presetUrl || null,
    storageKey: `wp_interview_practice_v1_${presetKey}`,
  };
}

function mountAll(): void {
  const targets = document.querySelectorAll<HTMLElement>(
    "#wp-interview-app-root, .wp-interview-app-root"
  );

  targets.forEach((host) => {
    if (host.dataset.mounted === "true") return;
    host.dataset.mounted = "true";

    const config = readConfigFromElement(host);
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });

    const styleTag = document.createElement("style");
    styleTag.textContent = appCss;

    const mountPoint = document.createElement("div");
    shadow.appendChild(styleTag);
    shadow.appendChild(mountPoint);

    createRoot(mountPoint).render(
      <React.StrictMode>
        <App config={config} />
      </React.StrictMode>
    );
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountAll);
} else {
  mountAll();
}

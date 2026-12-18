#!/usr/bin/env node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DASHBOARDS_DIR = 'infra/k8s/observability/grafana/dashboards';
const KUSTOMIZATION_PATH = 'infra/k8s/observability/kustomization.yaml';

const files = readdirSync(DASHBOARDS_DIR).filter((f) => f.endsWith('.json')).sort();
if (files.length === 0) {
  console.error(`No Grafana dashboard JSON files found in ${DASHBOARDS_DIR}`);
  process.exit(1);
}

const kustomizationText = readFileSync(KUSTOMIZATION_PATH, 'utf8');
const seenUids = new Set();
const errors = [];

for (const file of files) {
  const fullPath = join(DASHBOARDS_DIR, file);
  let dash;
  try {
    dash = JSON.parse(readFileSync(fullPath, 'utf8'));
  } catch (err) {
    errors.push(`${file}: invalid JSON (${err.message})`);
    continue;
  }

  if (!dash.uid || typeof dash.uid !== 'string') {
    errors.push(`${file}: missing uid`);
  } else if (seenUids.has(dash.uid)) {
    errors.push(`${file}: duplicate uid "${dash.uid}"`);
  } else {
    seenUids.add(dash.uid);
  }

  if (!dash.title || typeof dash.title !== 'string') {
    errors.push(`${file}: missing title`);
  }

  if (!kustomizationText.includes(`grafana/dashboards/${file}`)) {
    errors.push(`${file}: not registered in ${KUSTOMIZATION_PATH}`);
  }

  const panels = Array.isArray(dash.panels) ? dash.panels : [];
  for (const panel of panels) {
    if (panel.type === 'text' || panel.type === 'row') continue;

    const defaults = panel.fieldConfig?.defaults ?? {};
    const overrides = Array.isArray(panel.fieldConfig?.overrides) ? panel.fieldConfig.overrides : [];
    const frameOverrideIds = new Set(
      overrides
        .filter((o) => o?.matcher?.id === 'byFrameRefID' && Array.isArray(o.properties) && o.properties.some((p) => p.id === 'displayName' && String(p.value ?? '').trim().length > 0))
        .map((o) => o.matcher.options),
    );

    if ((panel.type === 'stat' || panel.type === 'bargauge') && !String(defaults.noValue ?? '').trim()) {
      errors.push(`${file} panel #${panel.id} ("${panel.title}"): missing informative fieldConfig.defaults.noValue`);
    }

    if (panel.type === 'stat' && panel.options?.textMode !== 'value') {
      errors.push(`${file} panel #${panel.id} ("${panel.title}"): stat panel should set options.textMode="value" to prevent refId fallback labels`);
    }

    const targets = Array.isArray(panel.targets) ? panel.targets : [];
    for (const target of targets) {
      if (panel.type === 'flamegraph' || panel.type === 'logs') continue;
      const hasLegend = typeof target.legendFormat === 'string' && target.legendFormat.trim().length > 0;
      const hasDefaultDisplayName = typeof defaults.displayName === 'string' && defaults.displayName.trim().length > 0;
      const hasFrameOverride = frameOverrideIds.has(target.refId);
      if (!hasLegend && !hasDefaultDisplayName && !hasFrameOverride) {
        errors.push(`${file} panel #${panel.id} ("${panel.title}") refId=${target.refId}: missing legendFormat, displayName, or byFrameRefID override`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error('Grafana dashboard validation failed:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`Grafana dashboard validation passed (${files.length} dashboards checked).`);

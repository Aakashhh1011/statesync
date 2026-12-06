import {
  ConflictFieldDiff,
  DashboardItem,
  NON_CRITICAL_STATE_FIELDS,
  WidgetItem,
  WorkspaceStatePayload,
  sanitizeStatePayload,
} from '@statesync/shared';

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a as Record<string, unknown>);
    const keysB = Object.keys(b as Record<string, unknown>);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(b, key) &&
        deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])
    );
  }
  return false;
}

export interface ThreeWayMergeResult {
  hasConflict: boolean;
  mergedPayload: WorkspaceStatePayload;
  conflictingFields: ConflictFieldDiff[];
  autoMergedFields: string[];
}

function mergeWidgets(
  baseWidgets: WidgetItem[],
  serverWidgets: WidgetItem[],
  clientWidgets: WidgetItem[],
  dashboardTitle: string,
  dashboardId: string,
  conflictingFields: ConflictFieldDiff[],
  autoMergedFields: string[]
): WidgetItem[] {
  const baseMap = new Map(baseWidgets.map((w) => [w.id, w]));
  const serverMap = new Map(serverWidgets.map((w) => [w.id, w]));
  const clientMap = new Map(clientWidgets.map((w) => [w.id, w]));

  const allIds = new Set([...baseMap.keys(), ...serverMap.keys(), ...clientMap.keys()]);
  const merged: WidgetItem[] = [];

  for (const id of allIds) {
    const baseW = baseMap.get(id);
    const serverW = serverMap.get(id);
    const clientW = clientMap.get(id);

    if (!baseW) {
      if (serverW && !clientW) {
        merged.push(serverW);
      } else if (!serverW && clientW) {
        merged.push(clientW);
        autoMergedFields.push(`dashboard.${dashboardId}.widget.${clientW.title}`);
      } else if (serverW && clientW) {
        if (deepEqual(serverW, clientW)) {
          merged.push(serverW);
        } else {
          conflictingFields.push({
            field: `dashboards.${dashboardId}.widgets.${id}`,
            label: `${dashboardTitle} → ${serverW.title}`,
            baseValue: null,
            valueA: serverW,
            valueB: clientW,
          });
          merged.push(serverW);
        }
      }
      continue;
    }

    // Existed in base
    if (!serverW && !clientW) {
      continue; // Both deleted
    }
    if (!serverW && clientW) {
      if (deepEqual(baseW, clientW)) {
        // Deleted on server, untouched on client -> stay deleted
        continue;
      } else {
        conflictingFields.push({
          field: `dashboards.${dashboardId}.widgets.${id}`,
          label: `${dashboardTitle} → ${baseW.title} (deleted vs edited)`,
          baseValue: baseW,
          valueA: null,
          valueB: clientW,
        });
        continue;
      }
    }
    if (serverW && !clientW) {
      if (deepEqual(baseW, serverW)) {
        // Deleted on client, untouched on server -> delete
        autoMergedFields.push(`dashboard.${dashboardId}.widgetDeleted.${baseW.title}`);
        continue;
      } else {
        conflictingFields.push({
          field: `dashboards.${dashboardId}.widgets.${id}`,
          label: `${dashboardTitle} → ${baseW.title} (edited vs deleted)`,
          baseValue: baseW,
          valueA: serverW,
          valueB: null,
        });
        merged.push(serverW);
        continue;
      }
    }

    // Exists in all three
    if (serverW && clientW) {
      const serverChanged = !deepEqual(baseW, serverW);
      const clientChanged = !deepEqual(baseW, clientW);

      if (!clientChanged) {
        merged.push(serverW);
      } else if (clientChanged && !serverChanged) {
        merged.push(clientW);
        autoMergedFields.push(`dashboard.${dashboardId}.widget.${clientW.title}`);
      } else if (deepEqual(serverW, clientW)) {
        merged.push(serverW);
      } else {
        // Check widget subfields (title, value, content, subtitle, trend, order)
        const subMerged: WidgetItem = { ...serverW };
        let widgetHasConflict = false;
        const widgetKeys: (keyof WidgetItem)[] = ['title', 'value', 'content', 'subtitle', 'trend', 'order'];
        for (const key of widgetKeys) {
          const sCh = !deepEqual(baseW[key], serverW[key]);
          const cCh = !deepEqual(baseW[key], clientW[key]);
          if (cCh && !sCh) {
            (subMerged as unknown as Record<string, unknown>)[key] = clientW[key];
          } else if (cCh && sCh && !deepEqual(serverW[key], clientW[key])) {
            widgetHasConflict = true;
            conflictingFields.push({
              field: `dashboards.${dashboardId}.widgets.${id}.${key}`,
              label: `${dashboardTitle} → ${serverW.title} (${key})`,
              baseValue: baseW[key],
              valueA: serverW[key],
              valueB: clientW[key],
            });
          }
        }
        if (!widgetHasConflict) {
          autoMergedFields.push(`dashboard.${dashboardId}.widget.${serverW.title}`);
        }
        merged.push(subMerged);
      }
    }
  }

  return merged.sort((a, b) => a.order - b.order);
}

function mergeDashboards(
  baseDashboards: DashboardItem[],
  serverDashboards: DashboardItem[],
  clientDashboards: DashboardItem[],
  conflictingFields: ConflictFieldDiff[],
  autoMergedFields: string[]
): DashboardItem[] {
  const baseMap = new Map(baseDashboards.map((d) => [d.id, d]));
  const serverMap = new Map(serverDashboards.map((d) => [d.id, d]));
  const clientMap = new Map(clientDashboards.map((d) => [d.id, d]));

  const allIds = new Set([...baseMap.keys(), ...serverMap.keys(), ...clientMap.keys()]);
  const merged: DashboardItem[] = [];

  for (const id of allIds) {
    const baseD = baseMap.get(id);
    const serverD = serverMap.get(id);
    const clientD = clientMap.get(id);

    if (!baseD) {
      if (serverD && !clientD) {
        merged.push(serverD);
      } else if (!serverD && clientD) {
        merged.push(clientD);
        autoMergedFields.push(`dashboards.${clientD.title}`);
      } else if (serverD && clientD) {
        if (deepEqual(serverD, clientD)) {
          merged.push(serverD);
        } else {
          conflictingFields.push({
            field: `dashboards.${id}`,
            label: `Dashboard "${serverD.title}"`,
            baseValue: null,
            valueA: serverD,
            valueB: clientD,
          });
          merged.push(serverD);
        }
      }
      continue;
    }

    if (!serverD && !clientD) continue;
    if (!serverD && clientD) {
      if (deepEqual(baseD, clientD)) continue;
      conflictingFields.push({
        field: `dashboards.${id}`,
        label: `Dashboard "${baseD.title}" (deleted vs edited)`,
        baseValue: baseD,
        valueA: null,
        valueB: clientD,
      });
      continue;
    }
    if (serverD && !clientD) {
      if (deepEqual(baseD, serverD)) {
        autoMergedFields.push(`dashboards.deleted.${baseD.title}`);
        continue;
      }
      conflictingFields.push({
        field: `dashboards.${id}`,
        label: `Dashboard "${baseD.title}" (edited vs deleted)`,
        baseValue: baseD,
        valueA: serverD,
        valueB: null,
      });
      merged.push(serverD);
      continue;
    }

    if (serverD && clientD) {
      let title = serverD.title;
      const sTitleChanged = baseD.title !== serverD.title;
      const cTitleChanged = baseD.title !== clientD.title;
      if (cTitleChanged && !sTitleChanged) {
        title = clientD.title;
        autoMergedFields.push(`dashboards.${id}.title`);
      } else if (cTitleChanged && sTitleChanged && serverD.title !== clientD.title) {
        conflictingFields.push({
          field: `dashboards.${id}.title`,
          label: `Dashboard Title ("${serverD.title}" vs "${clientD.title}")`,
          baseValue: baseD.title,
          valueA: serverD.title,
          valueB: clientD.title,
        });
      }

      let layout = serverD.layout;
      const sLayoutChanged = baseD.layout !== serverD.layout;
      const cLayoutChanged = baseD.layout !== clientD.layout;
      if (cLayoutChanged && !sLayoutChanged) {
        layout = clientD.layout;
        autoMergedFields.push(`dashboards.${id}.layout`);
      } else if (cLayoutChanged && sLayoutChanged && serverD.layout !== clientD.layout) {
        conflictingFields.push({
          field: `dashboards.${id}.layout`,
          label: `Dashboard Layout (${serverD.title})`,
          baseValue: baseD.layout,
          valueA: serverD.layout,
          valueB: clientD.layout,
        });
      }

      const widgets = mergeWidgets(
        baseD.widgets,
        serverD.widgets,
        clientD.widgets,
        title,
        id,
        conflictingFields,
        autoMergedFields
      );

      merged.push({
        id,
        title,
        layout,
        widgets,
        updatedAt: Math.max(serverD.updatedAt, clientD.updatedAt),
      });
    }
  }

  return merged;
}

const CRITICAL_SIMPLE_FIELDS: Array<{
  key: keyof WorkspaceStatePayload;
  label: string;
}> = [
  { key: 'workspaceName', label: 'Workspace Name' },
  { key: 'activeProject', label: 'Active Project' },
  { key: 'activeDashboardId', label: 'Active Dashboard' },
  { key: 'workflowStage', label: 'Workflow Stage' },
  { key: 'unsavedNotes', label: 'Unsaved Notes' },
  { key: 'tempCalculations', label: 'Temporary Calculations' },
  { key: 'formProgress', label: 'Form & Checklist Progress' },
  { key: 'partiallyCompletedAction', label: 'Partially Completed Action' },
];

export function threeWayMergeState(
  rawBase: WorkspaceStatePayload,
  rawServer: WorkspaceStatePayload,
  rawClient: WorkspaceStatePayload
): ThreeWayMergeResult {
  const base = sanitizeStatePayload(rawBase);
  const server = sanitizeStatePayload(rawServer);
  const client = sanitizeStatePayload(rawClient);

  const conflictingFields: ConflictFieldDiff[] = [];
  const autoMergedFields: string[] = [];
  const merged: WorkspaceStatePayload = structuredClone(server);

  // 1. Non-critical UI fields: Last-Write-Wins (compare lastInteractionAt)
  const clientIsNewer = (client.lastInteractionAt ?? 0) >= (server.lastInteractionAt ?? 0);
  for (const field of NON_CRITICAL_STATE_FIELDS) {
    if (!deepEqual(server[field], client[field]) && clientIsNewer) {
      (merged as unknown as Record<string, unknown>)[field] = structuredClone(client[field]);
      autoMergedFields.push(field);
    }
  }
  merged.lastInteractionAt = Math.max(server.lastInteractionAt ?? 0, client.lastInteractionAt ?? 0);

  // 2. Simple / object critical fields
  for (const { key, label } of CRITICAL_SIMPLE_FIELDS) {
    const baseVal = base[key];
    const serverVal = server[key];
    const clientVal = client[key];

    const serverChanged = !deepEqual(baseVal, serverVal);
    const clientChanged = !deepEqual(baseVal, clientVal);

    if (!clientChanged) {
      (merged as unknown as Record<string, unknown>)[key] = structuredClone(serverVal);
    } else if (clientChanged && !serverChanged) {
      (merged as unknown as Record<string, unknown>)[key] = structuredClone(clientVal);
      autoMergedFields.push(key);
    } else if (deepEqual(serverVal, clientVal)) {
      (merged as unknown as Record<string, unknown>)[key] = structuredClone(serverVal);
    } else {
      conflictingFields.push({
        field: key,
        label,
        baseValue: baseVal,
        valueA: serverVal,
        valueB: clientVal,
      });
    }
  }

  // 3. Dashboards array (granular dashboard & widget merge)
  merged.dashboards = mergeDashboards(
    base.dashboards ?? [],
    server.dashboards ?? [],
    client.dashboards ?? [],
    conflictingFields,
    autoMergedFields
  );

  // Merge fieldTimestamps
  merged.fieldTimestamps = {
    ...(server.fieldTimestamps ?? {}),
    ...(client.fieldTimestamps ?? {}),
  };

  return {
    hasConflict: conflictingFields.length > 0,
    mergedPayload: sanitizeStatePayload(merged),
    conflictingFields,
    autoMergedFields,
  };
}

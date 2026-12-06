import { createDefaultWorkspacePayload, sanitizeStatePayload } from '@statesync/shared';
import { describe, expect, it } from 'vitest';
import { threeWayMergeState } from '../src/utils/merge.js';

describe('State Sanitization & Three-Way Merge Engine', () => {
  it('strips sensitive fields like password, token, and secret from state payloads', () => {
    const payload = createDefaultWorkspacePayload('ws-1', 'Test');
    const tainted = {
      ...payload,
      token: 'jwt-secret-123',
      password: 'my-password',
      nested: {
        apiKey: 'sk-live-secret',
        safeValue: 'visible',
      },
    };

    const sanitized = sanitizeStatePayload(tainted) as unknown as Record<string, unknown>;
    expect(sanitized.token).toBeUndefined();
    expect(sanitized.password).toBeUndefined();
    expect((sanitized.nested as Record<string, unknown>).apiKey).toBeUndefined();
    expect((sanitized.nested as Record<string, unknown>).safeValue).toBe('visible');
  });

  it('auto-merges independent changes across devices without conflict', () => {
    const base = createDefaultWorkspacePayload('ws-1', 'Sales');
    const server = structuredClone(base);
    server.unsavedNotes = 'Updated by Device A';

    const client = structuredClone(base);
    client.workflowStage = 'review';
    client.scrollPosition = { x: 0, y: 320 };
    client.lastInteractionAt = base.lastInteractionAt + 5000;

    const result = threeWayMergeState(base, server, client);
    expect(result.hasConflict).toBe(false);
    expect(result.mergedPayload.unsavedNotes).toBe('Updated by Device A');
    expect(result.mergedPayload.workflowStage).toBe('review');
    expect(result.mergedPayload.scrollPosition).toEqual({ x: 0, y: 320 });
    expect(result.autoMergedFields).toContain('workflowStage');
  });

  it('uses last-write-wins for non-critical UI fields without creating a conflict', () => {
    const base = createDefaultWorkspacePayload('ws-1', 'Sales');
    const server = structuredClone(base);
    server.openPanels.calculator = true;
    server.lastInteractionAt = 1000;

    const client = structuredClone(base);
    client.openPanels.calculator = false;
    client.scrollPosition = { x: 0, y: 600 };
    client.lastInteractionAt = 2000;

    const result = threeWayMergeState(base, server, client);
    expect(result.hasConflict).toBe(false);
    expect(result.mergedPayload.openPanels.calculator).toBe(false);
    expect(result.mergedPayload.scrollPosition.y).toBe(600);
  });

  it('detects conflicts when both devices modify the same critical widget or notes', () => {
    const base = createDefaultWorkspacePayload('ws-1', 'Sales');
    const server = structuredClone(base);
    server.dashboards[0].widgets[0].value = '$150,000';
    server.unsavedNotes = 'Device A notes';

    const client = structuredClone(base);
    client.dashboards[0].widgets[0].value = '$175,000';
    client.unsavedNotes = 'Device B notes';

    const result = threeWayMergeState(base, server, client);
    expect(result.hasConflict).toBe(true);
    expect(result.conflictingFields.length).toBeGreaterThanOrEqual(2);
    const fieldNames = result.conflictingFields.map((f) => f.field);
    expect(fieldNames).toContain('unsavedNotes');
  });
});

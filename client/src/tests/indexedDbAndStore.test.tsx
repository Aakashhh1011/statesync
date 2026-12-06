import { createDefaultWorkspacePayload } from '@statesync/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { RecoveryModal } from '../components/RecoveryModal';
import { createStateSyncDB } from '../db/indexedDb';
import { createWorkspaceStore, mainWorkspaceStore } from '../store/workspaceStore';

describe('IndexedDB Persistence, State Store & Recovery Modal', () => {
  it('persists snapshots and offline pending queue items to Dexie IndexedDB', async () => {
    const db = createStateSyncDB(`TestDB_${Date.now()}`);
    const payload = createDefaultWorkspacePayload('ws-offline-1', 'Offline Workspace');
    payload.unsavedNotes = 'Offline draft preserved in IndexedDB';

    await db.saveLocalSnapshot({
      id: 'snap-1',
      userId: 'user-1',
      deviceId: 'dev-1',
      workspaceId: 'ws-offline-1',
      version: 2,
      timestamp: Date.now(),
      statePayload: payload,
      syncStatus: 'PENDING',
    });

    await db.enqueuePendingChange({
      workspaceId: 'ws-offline-1',
      deviceId: 'dev-1',
      baseVersion: 2,
      idempotencyKey: 'key-123',
      statePayload: payload,
      createdAt: Date.now(),
    });

    const latest = await db.getLatestLocalSnapshot('ws-offline-1');
    expect(latest).toBeDefined();
    expect(latest?.statePayload.unsavedNotes).toBe('Offline draft preserved in IndexedDB');

    const queue = await db.getPendingQueue('ws-offline-1');
    expect(queue).toHaveLength(1);
    expect(queue[0].idempotencyKey).toBe('key-123');

    await db.clearAll();
    expect(await db.getPendingCount()).toBe(0);
  });

  it('captures dashboard, widget, notes, and workflow stage mutations in Zustand store', () => {
    const db = createStateSyncDB(`StoreTestDB_${Date.now()}`);
    const store = createWorkspaceStore('dev-test', db);
    const initial = createDefaultWorkspacePayload('ws-2', 'Analytics');
    store.getState().setPayloadDirect(initial, 1);

    const newDash = store.getState().createDashboard('Sales Analytics');
    expect(newDash).not.toBeNull();
    expect(store.getState().payload?.dashboards).toHaveLength(2);

    store.getState().setUnsavedNotes('Offline calculation notes');
    store.getState().setWorkflowStage('review');
    store.getState().togglePanel('calculator');

    const updated = store.getState().payload!;
    expect(updated.unsavedNotes).toBe('Offline calculation notes');
    expect(updated.workflowStage).toBe('review');
    expect(updated.openPanels.calculator).toBe(true);
    expect(store.getState().dirtySeq).toBeGreaterThanOrEqual(4);
  });

  it('renders RecoveryModal and invokes resume action', async () => {
    const payload = createDefaultWorkspacePayload('ws-rec', 'Recovery Workspace');
    payload.unsavedNotes = 'Important unsaved note';
    payload.workflowStage = 'review';

    const acceptSpy = vi.fn().mockResolvedValue(payload);
    mainWorkspaceStore.setState({
      showRecoveryModal: true,
      recoveryCandidate: {
        workspaceId: 'ws-rec',
        snapshotId: 'snap-rec',
        workspaceName: 'Recovery Workspace',
        version: 4,
        payload,
        syncedAt: new Date().toISOString(),
        deviceName: 'MacBook Pro',
      },
      acceptRecovery: acceptSpy,
    });

    const { unmount } = render(
      <MemoryRouter>
        <RecoveryModal />
      </MemoryRouter>
    );

    expect(screen.getByText('Welcome back! Your workspace is ready.')).toBeInTheDocument();
    expect(screen.getByText(/Important unsaved note/)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('resume-workspace-btn'));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(acceptSpy).toHaveBeenCalledWith('RESUMED');

    unmount();
    mainWorkspaceStore.getState().resetStore();
  });
});

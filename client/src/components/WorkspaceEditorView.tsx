import type { DashboardLayout, WidgetType, WorkflowStage } from '@statesync/shared';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  CheckSquare,
  Code2,
  Columns,
  Edit3,
  FileText,
  FolderOpen,
  Grid,
  Maximize2,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { type StoreApi, useStore } from 'zustand';
import { type DeviceWorkspaceState } from '../store/workspaceStore';
import { cn } from '../utils/cn';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/Card';
import { Input, Textarea } from './ui/Input';

interface WorkspaceEditorViewProps {
  store: StoreApi<DeviceWorkspaceState>;
  compact?: boolean;
  testIdPrefix?: string;
}

const WORKFLOW_STAGES: WorkflowStage[] = ['draft', 'analysis', 'review', 'ready'];
const PROJECT_PRESETS = ['Core Operations', 'Q4 Revenue Rollout', 'Enterprise Funnel', 'Mobile Expansion'];

export const WorkspaceEditorView: React.FC<WorkspaceEditorViewProps> = ({
  store,
  compact = false,
  testIdPrefix = 'editor',
}) => {
  const payload = useStore(store, (s) => s.payload);
  const confirmedVersion = useStore(store, (s) => s.confirmedVersion);
  const pendingCount = useStore(store, (s) => s.pendingCount);

  const actions = store.getState();

  const [newDashTitle, setNewDashTitle] = useState('');
  const [renamingDashId, setRenamingDashId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [newWidgetType, setNewWidgetType] = useState<WidgetType>('revenue');
  const [newWidgetTitle, setNewWidgetTitle] = useState('');
  const [editingWidgetId, setEditingWidgetId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const restoredScrollForRef = useRef<string | null>(null);

  // Restore scroll position when workspace/payload loads
  useEffect(() => {
    if (!payload || !scrollContainerRef.current) return;
    const key = `${payload.workspaceId}:${confirmedVersion}`;
    if (restoredScrollForRef.current !== key && payload.scrollPosition.y > 0) {
      restoredScrollForRef.current = key;
      scrollContainerRef.current.scrollTo({
        top: payload.scrollPosition.y,
        left: payload.scrollPosition.x,
      });
    }
  }, [payload?.workspaceId, confirmedVersion]);

  if (!payload) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-xs text-[var(--text-muted)]">
        Loading workspace snapshot...
      </div>
    );
  }

  const activeDashboard =
    payload.dashboards.find((d) => d.id === payload.activeDashboardId) ?? payload.dashboards[0];

  const sortedWidgets = activeDashboard
    ? [...activeDashboard.widgets].sort((a, b) => a.order - b.order)
    : [];

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    actions.setScrollPosition(Math.round(target.scrollLeft), Math.round(target.scrollTop));
  };

  const handleCreateDashboard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDashTitle.trim()) return;
    actions.createDashboard(newDashTitle.trim());
    setNewDashTitle('');
    actions.setPartiallyCompletedAction(null);
  };

  const handleAddWidget = () => {
    if (!activeDashboard) return;
    const labelMap: Record<WidgetType, string> = {
      revenue: 'Revenue',
      transactions: 'Transactions',
      conversion: 'Conversion Rate',
      notes: 'Notes',
      metric: 'Custom Metric',
      tasks: 'Action Items',
    };
    actions.addWidget(
      activeDashboard.id,
      newWidgetType,
      newWidgetTitle.trim() || labelMap[newWidgetType]
    );
    setNewWidgetTitle('');
  };

  const layoutGridClass: Record<DashboardLayout, string> = {
    grid: compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
    columns: 'grid-cols-1 md:grid-cols-2',
    focus: 'grid-cols-1',
  };

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      data-testid={`${testIdPrefix}-container`}
      className={cn(
        'space-y-4 overflow-y-auto',
        compact ? 'max-h-[680px] pr-1' : 'h-full'
      )}
    >
      {/* Top Workspace Context Bar: Active Project + Workflow Stage + Panel Toggles */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
              <span>Project:</span>
            </div>
            <select
              value={
                PROJECT_PRESETS.includes(payload.activeProject) ? payload.activeProject : '__custom'
              }
              onChange={(e) => {
                if (e.target.value !== '__custom') actions.setActiveProject(e.target.value);
              }}
              data-testid={`${testIdPrefix}-project-select`}
              className="h-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-primary)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {PROJECT_PRESETS.map((proj) => (
                <option key={proj} value={proj}>
                  {proj}
                </option>
              ))}
              {!PROJECT_PRESETS.includes(payload.activeProject) && (
                <option value="__custom">{payload.activeProject}</option>
              )}
            </select>
            <Input
              value={payload.activeProject}
              onChange={(e) => actions.setActiveProject(e.target.value)}
              className="h-8 w-44 text-xs"
              placeholder="Custom project..."
            />
          </div>

          {/* Workflow Stage Stepper */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-1">
            {WORKFLOW_STAGES.map((stage) => (
              <button
                key={stage}
                onClick={() => actions.setWorkflowStage(stage)}
                data-testid={`${testIdPrefix}-stage-${stage}`}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer',
                  payload.workflowStage === stage
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
                )}
              >
                {stage}
              </button>
            ))}
          </div>
        </div>

        {/* Sub-navigation Tabs & Side Panel Toggles */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex flex-wrap items-center gap-1">
            {(['canvas', 'notes', 'calculations', 'workflow'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => actions.setActiveTab(tab)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer',
                  payload.activeTab === tab
                    ? 'bg-[var(--bg-muted)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={payload.openPanels.notes ? 'primary' : 'outline'}
              onClick={() => actions.togglePanel('notes')}
              data-testid={`${testIdPrefix}-panel-notes-btn`}
            >
              <FileText className="h-3.5 w-3.5" />
              Notes
            </Button>
            <Button
              size="sm"
              variant={payload.openPanels.calculator ? 'primary' : 'outline'}
              onClick={() => actions.togglePanel('calculator')}
              data-testid={`${testIdPrefix}-panel-calc-btn`}
            >
              <Calculator className="h-3.5 w-3.5" />
              Calculator
            </Button>
            <Button
              size="sm"
              variant={payload.openPanels.inspector ? 'primary' : 'outline'}
              onClick={() => actions.togglePanel('inspector')}
              data-testid={`${testIdPrefix}-panel-inspector-btn`}
            >
              <Code2 className="h-3.5 w-3.5" />
              State JSON
            </Button>
            <Badge variant={pendingCount > 0 ? 'warning' : 'success'}>
              v{confirmedVersion} · {pendingCount > 0 ? `${pendingCount} unsynced` : 'Synced'}
            </Badge>
          </div>
        </div>
      </div>

      {/* Dashboard Tabs & Create Dashboard */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {payload.dashboards.map((dash) => (
            <div key={dash.id} className="flex items-center">
              {renamingDashId === dash.id ? (
                <div className="flex items-center gap-1">
                  <Input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    data-testid={`${testIdPrefix}-rename-dashboard-input`}
                    className="h-7 w-40 text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      if (renameValue.trim()) {
                        actions.renameDashboard(dash.id, renameValue.trim());
                      }
                      setRenamingDashId(null);
                    }}
                    data-testid={`${testIdPrefix}-save-dashboard-title-btn`}
                  >
                    Save
                  </Button>
                </div>
              ) : (
                <button
                  onClick={() => actions.setActiveDashboard(dash.id)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    activeDashboard?.id === dash.id
                      ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-400'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <span>{dash.title}</span>
                </button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateDashboard} className="flex items-center gap-2">
          <Input
            value={newDashTitle}
            onChange={(e) => {
              setNewDashTitle(e.target.value);
              actions.updateFormProgress({ draftDashboardName: e.target.value });
              actions.setPartiallyCompletedAction(
                e.target.value
                  ? {
                      type: 'Creating Dashboard',
                      draftValue: e.target.value,
                      startedAt: Date.now(),
                    }
                  : null
              );
            }}
            placeholder="New dashboard name..."
            data-testid={`${testIdPrefix}-new-dashboard-input`}
            className="h-8 w-44 text-xs"
          />
          <Button type="submit" size="sm" data-testid={`${testIdPrefix}-create-dashboard-btn`}>
            <Plus className="h-3.5 w-3.5" />
            Add Dashboard
          </Button>
        </form>
      </div>

      {/* Main Editor Area + Optional Side Panels */}
      <div className={cn('grid gap-4', compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12')}>
        {/* Left/Main Dashboard Canvas */}
        <div
          className={cn(
            'space-y-4',
            compact
              ? ''
              : payload.openPanels.notes ||
                  payload.openPanels.calculator ||
                  payload.openPanels.inspector
                ? 'lg:col-span-8'
                : 'lg:col-span-12'
          )}
        >
          {activeDashboard ? (
            <Card>
              <CardHeader className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base" data-testid={`${testIdPrefix}-active-dashboard-title`}>
                    {activeDashboard.title}
                  </CardTitle>
                  <button
                    onClick={() => {
                      setRenamingDashId(activeDashboard.id);
                      setRenameValue(activeDashboard.title);
                    }}
                    title="Rename dashboard"
                    data-testid={`${testIdPrefix}-rename-dashboard-btn`}
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {payload.dashboards.length > 1 && (
                    <button
                      onClick={() => actions.deleteDashboard(activeDashboard.id)}
                      title="Delete dashboard"
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Layout Switcher & Add Widget Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5">
                    {(
                      [
                        { id: 'grid', icon: Grid, label: 'Grid' },
                        { id: 'columns', icon: Columns, label: 'Columns' },
                        { id: 'focus', icon: Maximize2, label: 'Focus' },
                      ] as const
                    ).map((l) => (
                      <button
                        key={l.id}
                        onClick={() => actions.setDashboardLayout(activeDashboard.id, l.id)}
                        title={`${l.label} layout`}
                        className={cn(
                          'rounded-md p-1.5 text-xs cursor-pointer',
                          activeDashboard.layout === l.id
                            ? 'bg-indigo-600 text-white'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <l.icon className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </div>

                  <select
                    value={newWidgetType}
                    onChange={(e) => setNewWidgetType(e.target.value as WidgetType)}
                    className="h-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-primary)] px-2 text-xs"
                  >
                    <option value="revenue">Revenue</option>
                    <option value="transactions">Transactions</option>
                    <option value="conversion">Conversion Rate</option>
                    <option value="notes">Notes Widget</option>
                    <option value="metric">Metric</option>
                    <option value="tasks">Tasks</option>
                  </select>
                  <Input
                    value={newWidgetTitle}
                    onChange={(e) => setNewWidgetTitle(e.target.value)}
                    placeholder="Widget title..."
                    className="h-8 w-32 text-xs"
                  />
                  <Button size="sm" onClick={handleAddWidget} data-testid={`${testIdPrefix}-add-widget-btn`}>
                    <Plus className="h-3.5 w-3.5" />
                    Widget
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="pt-4">
                <div className={cn('grid gap-3', layoutGridClass[activeDashboard.layout])}>
                  {sortedWidgets.map((widget, idx) => {
                    const isSelected = payload.selectedWidgetIds.includes(widget.id);
                    const isEditing = editingWidgetId === widget.id;

                    return (
                      <div
                        key={widget.id}
                        data-testid={`${testIdPrefix}-widget-${widget.type}`}
                        className={cn(
                          'rounded-xl border p-4 transition-all',
                          isSelected
                            ? 'border-indigo-500 bg-indigo-500/5 ring-1 ring-indigo-500/30'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)]'
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            onClick={() => actions.toggleSelectWidget(widget.id)}
                            className="text-left cursor-pointer"
                          >
                            <div className="text-xs font-medium text-[var(--text-muted)]">
                              {widget.title}
                            </div>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => actions.moveWidget(activeDashboard.id, widget.id, 'up')}
                              disabled={idx === 0}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() =>
                                actions.moveWidget(activeDashboard.id, widget.id, 'down')
                              }
                              disabled={idx === sortedWidgets.length - 1}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() =>
                                setEditingWidgetId(isEditing ? null : widget.id)
                              }
                              data-testid={`${testIdPrefix}-edit-widget-${widget.id}`}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] cursor-pointer"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => actions.removeWidget(activeDashboard.id, widget.id)}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="mt-2 space-y-2">
                            <Input
                              value={widget.title}
                              onChange={(e) =>
                                actions.updateWidget(activeDashboard.id, widget.id, {
                                  title: e.target.value,
                                })
                              }
                              placeholder="Title"
                              className="h-7 text-xs"
                            />
                            <Input
                              value={widget.value}
                              onChange={(e) =>
                                actions.updateWidget(activeDashboard.id, widget.id, {
                                  value: e.target.value,
                                })
                              }
                              data-testid={`${testIdPrefix}-widget-value-input-${widget.type}`}
                              placeholder="Value"
                              className="h-7 text-xs"
                            />
                            <Input
                              value={widget.trend ?? ''}
                              onChange={(e) =>
                                actions.updateWidget(activeDashboard.id, widget.id, {
                                  trend: e.target.value,
                                })
                              }
                              placeholder="Trend (e.g. +14%)"
                              className="h-7 text-xs"
                            />
                            {widget.type === 'notes' || widget.type === 'tasks' ? (
                              <Textarea
                                rows={2}
                                value={widget.content ?? ''}
                                onChange={(e) =>
                                  actions.updateWidget(activeDashboard.id, widget.id, {
                                    content: e.target.value,
                                  })
                                }
                                className="text-xs"
                              />
                            ) : null}
                            <Button size="sm" onClick={() => setEditingWidgetId(null)}>
                              Done
                            </Button>
                          </div>
                        ) : (
                          <div className="mt-2">
                            <div className="flex items-baseline justify-between gap-2">
                              <div className="text-xl font-bold tracking-tight">{widget.value}</div>
                              {widget.trend && (
                                <Badge variant="success" className="text-[10px]">
                                  {widget.trend}
                                </Badge>
                              )}
                            </div>
                            {widget.subtitle && (
                              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                                {widget.subtitle}
                              </div>
                            )}
                            {widget.content && (
                              <p className="mt-2 rounded-lg bg-[var(--bg-primary)] p-2 text-xs text-[var(--text-secondary)]">
                                {widget.content}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Workflow Checklist & Unfinished Form Progress */}
          {(payload.activeTab === 'workflow' || !compact) && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckSquare className="h-4 w-4 text-indigo-400" />
                  Workflow Form Progress & Action Checklist
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs text-[var(--text-muted)]">
                      Draft Project Proposal Name (persisted unfinished)
                    </label>
                    <Input
                      value={payload.formProgress.draftProjectName}
                      onChange={(e) =>
                        actions.updateFormProgress({ draftProjectName: e.target.value })
                      }
                      placeholder="e.g., EMEA Q1 Launch Plan"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-[var(--text-muted)]">Active Filter Query</label>
                    <Input
                      value={payload.formProgress.filterQuery}
                      onChange={(e) => actions.updateFormProgress({ filterQuery: e.target.value })}
                      placeholder="Filter metrics..."
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  {payload.formProgress.checklist.map((item) => (
                    <label
                      key={item.id}
                      className="flex items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => actions.toggleChecklistItem(item.id)}
                        className="h-3.5 w-3.5 accent-indigo-500"
                      />
                      <span className={item.done ? 'line-through text-[var(--text-muted)]' : ''}>
                        {item.label}
                      </span>
                    </label>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Side Panels (Notes, Temp Calculator, State JSON Inspector) */}
        {(payload.openPanels.notes ||
          payload.openPanels.calculator ||
          payload.openPanels.inspector) && (
          <div className={cn('space-y-4', compact ? '' : 'lg:col-span-4')}>
            {payload.openPanels.notes && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-cyan-400" />
                    Unsaved Notes Scratchpad
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Textarea
                    rows={5}
                    value={payload.unsavedNotes}
                    onChange={(e) => actions.setUnsavedNotes(e.target.value)}
                    data-testid={`${testIdPrefix}-notes-textarea`}
                    placeholder="Type working notes here — even while offline. Restored automatically across devices..."
                    className="text-xs"
                  />
                </CardContent>
              </Card>
            )}

            {payload.openPanels.calculator && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Calculator className="h-4 w-4 text-emerald-400" />
                    Temporary Forecast Calculator
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)]">Base Revenue ($)</label>
                      <Input
                        type="number"
                        value={payload.tempCalculations.baseRevenue}
                        onChange={(e) =>
                          actions.updateTempCalculations({
                            baseRevenue: Number(e.target.value) || 0,
                          })
                        }
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[var(--text-muted)]">Growth Rate (%)</label>
                      <Input
                        type="number"
                        value={payload.tempCalculations.growthRate}
                        onChange={(e) =>
                          actions.updateTempCalculations({
                            growthRate: Number(e.target.value) || 0,
                          })
                        }
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="text-[11px] text-emerald-400">Projected Total</div>
                    <div className="mt-0.5 text-lg font-bold">
                      ${payload.tempCalculations.projectedTotal.toLocaleString()}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {payload.openPanels.inspector && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-indigo-400" />
                    Captured Snapshot Payload
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <pre className="max-h-64 overflow-auto rounded-lg bg-[var(--bg-primary)] p-3 font-mono text-[10px] text-[var(--text-secondary)]">
                    {JSON.stringify(payload, null, 2)}
                  </pre>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

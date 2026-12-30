"use client";

import React, { useState } from "react";
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
} from "@dnd-kit/core";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { GripVertical, ArrowRightLeft, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface KanbanColumn {
  id: string;
  title: string;
  badgeColor?: string;
}

export interface KanbanBoardProps<T extends { id: string }> {
  columns: KanbanColumn[];
  items: T[];
  getStatus: (item: T) => string;
  onStatusChange: (item: T, nextStatus: string) => Promise<void> | void;
  renderCardBody: (item: T) => React.ReactNode;
  emptyText?: string;
  canMove?: (item: T, targetStatus: string) => boolean;
}

function DraggableKanbanCard<T extends { id: string }>({
  item,
  currentStatus,
  columns,
  onStatusChange,
  renderCardBody,
  canMove,
  busyId,
}: {
  item: T;
  currentStatus: string;
  columns: KanbanColumn[];
  onStatusChange: (item: T, nextStatus: string) => Promise<void> | void;
  renderCardBody: (item: T) => React.ReactNode;
  canMove?: (item: T, targetStatus: string) => boolean;
  busyId: string | null;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: item.id,
    data: { status: currentStatus },
  });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        zIndex: 40,
      }
    : undefined;

  const availableTargets = columns.filter(
    (c) => c.id !== currentStatus && (!canMove || canMove(item, c.id))
  );

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "bg-card text-card-foreground border border-border rounded-xl p-3.5 shadow-xs space-y-2.5 transition-shadow",
        isDragging && "shadow-xl ring-2 ring-brand/40 opacity-90",
        busyId === item.id && "opacity-60 pointer-events-none"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">{renderCardBody(item)}</div>

        <button
          type="button"
          {...listeners}
          {...attributes}
          aria-label="Drag card"
          title="Drag to move column"
          className="hidden md:flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-grab active:cursor-grabbing shrink-0"
        >
          <GripVertical className="w-4 h-4" />
        </button>
      </div>

      {/* Accessible Tap Menu for Phones (and quick keyboard move on all viewports) */}
      {availableTargets.length > 0 && (
        <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                disabled={busyId === item.id}
                className="w-full min-h-[44px] md:min-h-[36px] px-3 py-1.5 rounded-lg bg-muted/60 hover:bg-muted text-xs font-semibold text-foreground flex items-center justify-between gap-2 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-brand" />
                  Move Stage
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-50 min-w-[180px] bg-card text-card-foreground border border-border rounded-xl shadow-xl p-1"
              >
                {availableTargets.map((col) => (
                  <DropdownMenu.Item
                    key={col.id}
                    onSelect={() => onStatusChange(item, col.id)}
                    className="flex items-center gap-2 px-3 min-h-[44px] md:min-h-[36px] py-1.5 text-xs font-medium rounded-lg hover:bg-muted focus:bg-muted cursor-pointer outline-none"
                  >
                    Move to <strong>{col.title}</strong>
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      )}
    </div>
  );
}

function DroppableLane({
  column,
  count,
  children,
  emptyText,
}: {
  column: KanbanColumn;
  count: number;
  children: React.ReactNode;
  emptyText: string;
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: column.id,
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex flex-col rounded-2xl border border-border bg-muted/40 p-3 min-h-[260px] transition-colors",
        isOver && "border-brand bg-brand/5"
      )}
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-border">
        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
          {column.title}
        </span>
        <span
          className={cn(
            "px-2 py-0.5 rounded-full text-[11px] font-bold border",
            column.badgeColor || "bg-card text-muted-foreground border-border"
          )}
        >
          {count}
        </span>
      </div>

      {count === 0 ? (
        <div className="flex-1 flex items-center justify-center text-center p-4 text-xs text-muted-foreground border border-dashed border-border/70 rounded-xl">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-2.5">{children}</div>
      )}
    </div>
  );
}

export function KanbanBoard<T extends { id: string }>({
  columns,
  items,
  getStatus,
  onStatusChange,
  renderCardBody,
  emptyText = "No items in this stage",
  canMove,
}: KanbanBoardProps<T>) {
  const [activeMobileStage, setActiveMobileStage] = useState<string>(columns[0]?.id || "");
  const [busyId, setBusyId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  );

  const triggerChange = async (item: T, targetStatus: string) => {
    if (getStatus(item) === targetStatus) return;
    if (canMove && !canMove(item, targetStatus)) return;
    setBusyId(item.id);
    try {
      await onStatusChange(item, targetStatus);
    } finally {
      setBusyId(null);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const item = items.find((i) => i.id === String(active.id));
    if (!item) return;
    const targetStatus = String(over.id);
    if (columns.some((c) => c.id === targetStatus)) {
      triggerChange(item, targetStatus);
    }
  };

  const grouped = columns.map((col) => ({
    col,
    colItems: items.filter((item) => getStatus(item) === col.id),
  }));

  return (
    <div className="space-y-4">
      {/* Mobile (< md): Stage Selector Pills + Full-width Stack with Tap Menu */}
      <div className="md:hidden space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {grouped.map(({ col, colItems }) => {
            const active = activeMobileStage === col.id;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => setActiveMobileStage(col.id)}
                className={cn(
                  "min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 border transition-colors",
                  active
                    ? "bg-brand text-white border-brand shadow-xs"
                    : "bg-card text-foreground border-border"
                )}
              >
                <span>{col.title}</span>
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-full text-[10px]",
                    active ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                  )}
                >
                  {colItems.length}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {(grouped.find((g) => g.col.id === activeMobileStage)?.colItems || []).length === 0 ? (
            <div className="bg-card border border-dashed border-border rounded-xl p-6 text-center text-xs text-muted-foreground">
              {emptyText}
            </div>
          ) : (
            (grouped.find((g) => g.col.id === activeMobileStage)?.colItems || []).map((item) => (
              <DraggableKanbanCard
                key={item.id}
                item={item}
                currentStatus={getStatus(item)}
                columns={columns}
                onStatusChange={triggerChange}
                renderCardBody={renderCardBody}
                canMove={canMove}
                busyId={busyId}
              />
            ))
          )}
        </div>
      </div>

      {/* Desktop / Tablet (>= md): @dnd-kit Drag & Drop Board */}
      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div
          className="hidden md:grid gap-4 items-start"
          style={{
            gridTemplateColumns: `repeat(${Math.min(4, Math.max(2, columns.length))}, minmax(0, 1fr))`,
          }}
        >
          {grouped.map(({ col, colItems }) => (
            <DroppableLane
              key={col.id}
              column={col}
              count={colItems.length}
              emptyText={emptyText}
            >
              {colItems.map((item) => (
                <DraggableKanbanCard
                  key={item.id}
                  item={item}
                  currentStatus={col.id}
                  columns={columns}
                  onStatusChange={triggerChange}
                  renderCardBody={renderCardBody}
                  canMove={canMove}
                  busyId={busyId}
                />
              ))}
            </DroppableLane>
          ))}
        </div>
      </DndContext>
    </div>
  );
}

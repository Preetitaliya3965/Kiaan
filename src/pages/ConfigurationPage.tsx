import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Grid2x2,
  Pencil,
  Plus,
  Receipt,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { CafeTable } from '../types.ts';
import { MenuPage } from './MenuPage.tsx';
import { OffersPage } from './OffersPage.tsx';
import { CustomersPage } from './CustomersPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { StaffPage } from './StaffPage.tsx';

type ConfigTab = 'menu' | 'tables' | 'offers' | 'customers' | 'settings' | 'staff';

function TableConfigPanel() {
  const { apiFetch, syncVersion } = useAuth();
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newCapacity, setNewCapacity] = useState('4');
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editCapacity, setEditCapacity] = useState('4');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadTables = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch<CafeTable[]>('/api/tables');
      setTables(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load tables');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadTables();
  }, [loadTables, syncVersion.tables]);

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/tables', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          capacity: Math.max(1, Number(newCapacity || 4)),
        }),
      });
      setNewName('');
      setNewCapacity('4');
      setNotice('Dining table added.');
      await loadTables();
    } catch (err: any) {
      setError(err.message || 'Failed to add table');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveEdit = async (table: CafeTable) => {
    if (!editName.trim()) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/tables/${table.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editName.trim(),
          capacity: Math.max(1, Number(editCapacity || table.capacity || 4)),
        }),
      });
      setEditingId(null);
      setNotice(`Updated ${editName.trim()}.`);
      await loadTables();
    } catch (err: any) {
      setError(err.message || 'Failed to update table');
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/tables/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice('Table deleted.');
      await loadTables();
    } catch (err: any) {
      setError(err.message || 'Failed to delete table');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-line bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <h3 className="text-sm font-bold text-ink">Dining Tables &amp; Seating</h3>
            <p className="text-xs text-muted">
              Add, rename, adjust seat capacity, or remove unoccupied dining tables.
            </p>
          </div>
          <form onSubmit={handleAddTable} className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Table name (e.g. T9, Patio 1)"
              className="w-48 rounded-md border border-line px-3 py-2 outline-none focus:border-brand"
            />
            <input
              type="number"
              min="1"
              max="30"
              value={newCapacity}
              onChange={(e) => setNewCapacity(e.target.value)}
              placeholder="Seats"
              className="w-20 rounded-md border border-line px-2.5 py-2 font-mono tabular-nums outline-none focus:border-brand"
              title="Seat capacity"
            />
            <button
              type="submit"
              disabled={adding}
              className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {adding ? 'Adding...' : 'Add Table'}
            </button>
          </form>
        </div>

        {error && (
          <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="h-40 animate-pulse rounded-md bg-surface-alt" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Table Name</th>
                  <th className="px-3 py-2.5 text-right">Seats</th>
                  <th className="px-3 py-2.5">Current Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {tables.map((t) => (
                  <tr key={t.id} className="hover:bg-surface-tint">
                    <td className="px-3 py-2.5 font-semibold text-ink">
                      {editingId === t.id ? (
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-44 rounded border border-line-strong px-2 py-1 text-xs"
                        />
                      ) : (
                        t.name
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {editingId === t.id ? (
                        <input
                          type="number"
                          min="1"
                          max="30"
                          value={editCapacity}
                          onChange={(e) => setEditCapacity(e.target.value)}
                          className="w-20 rounded border border-line-strong px-2 py-1 text-right font-mono text-xs"
                        />
                      ) : (
                        `${t.capacity} seats`
                      )}
                    </td>
                    <td className="px-3 py-2.5 capitalize">
                      <span
                        className={`font-semibold ${
                          t.status === 'occupied'
                            ? 'text-red-700'
                            : t.status === 'reserved'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {editingId === t.id ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleSaveEdit(t)}
                            className="rounded bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                            title="Save"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-line p-1.5 text-muted hover:bg-surface-alt"
                            title="Cancel"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(t.id);
                              setEditName(t.name);
                              setEditCapacity(String(t.capacity));
                            }}
                            className="rounded p-1.5 text-ink-soft hover:bg-surface-alt"
                            title="Edit Table"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {t.status !== 'occupied' && (
                            <>
                              {confirmDeleteId === t.id ? (
                                <span className="ml-1 inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDelete(t.id)}
                                    className="rounded bg-red-600 px-2 py-1 text-[10px] font-semibold text-white"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded border border-line px-1.5 py-1 text-[10px]"
                                  >
                                    No
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(t.id)}
                                  className="rounded p-1.5 text-red-600 hover:bg-red-50"
                                  title="Delete Table"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {tables.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-muted">
                      No dining tables configured yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfigurationPage() {
  const { actor } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const canManageSettings = isAdmin || Boolean(actor?.permissions?.canManageSettings);
  const canManageEmployees = isAdmin || Boolean(actor?.permissions?.canManageEmployees);

  const tabs: Array<{ id: ConfigTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [];

  if (canManageSettings) {
    tabs.push(
      { id: 'menu', label: 'Menu & Categories', icon: UtensilsCrossed },
      { id: 'tables', label: 'Tables', icon: Grid2x2 },
      { id: 'offers', label: 'Offers & Discounts', icon: Tag },
      { id: 'customers', label: 'Customers & Loyalty', icon: Users },
      { id: 'settings', label: 'Tax, Receipt & Printer', icon: Receipt }
    );
  }
  if (canManageEmployees) {
    tabs.push({ id: 'staff', label: 'Staff & Permissions', icon: ShieldCheck });
  }

  const [activeTab, setActiveTab] = useState<ConfigTab>(
    canManageSettings ? 'menu' : canManageEmployees ? 'staff' : 'menu'
  );

  if (tabs.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-surface p-8 text-center">
        <Settings className="mx-auto mb-2 h-8 w-8 text-line-strong" />
        <p className="text-sm font-bold text-ink">Configuration Access Restricted</p>
        <p className="mt-1 text-xs text-muted">
          Contact Admin to enable Menu, Store Settings, or Staff permissions.
        </p>
      </div>
    );
  }

  const resolvedTab = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0].id;

  return (
    <div className="space-y-4">
      {/* Configuration Sub-navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = resolvedTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-espresso text-white'
                    : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {resolvedTab === 'menu' && <MenuPage />}
      {resolvedTab === 'tables' && <TableConfigPanel />}
      {resolvedTab === 'offers' && <OffersPage />}
      {resolvedTab === 'customers' && <CustomersPage />}
      {resolvedTab === 'settings' && <SettingsPage />}
      {resolvedTab === 'staff' && <StaffPage />}
    </div>
  );
}

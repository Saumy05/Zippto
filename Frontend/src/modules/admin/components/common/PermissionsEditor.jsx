import React from 'react';
import { PERMISSION_GROUPS, getAllPermissionKeys, countEnabledPermissions } from '../../utils/permissionsConfig';

/** Checkbox grid for a { key: boolean } permissions map, grouped by module. */
const PermissionsEditor = ({ permissions, onChange }) => {
  const all = getAllPermissionKeys();
  const toggle = (key) => onChange({ ...permissions, [key]: !permissions[key] });
  const setAll = (value) => onChange(Object.fromEntries(all.map((k) => [k, value])));
  const toggleGroup = (keys, value) => onChange({ ...permissions, ...Object.fromEntries(keys.map((k) => [k, value])) });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-gray-500 uppercase">Permissions ({countEnabledPermissions(permissions)}/{all.length})</p>
        <div className="flex gap-2 text-xs font-bold">
          <button type="button" onClick={() => setAll(true)} className="text-amber-700 hover:underline">Select all</button>
          <button type="button" onClick={() => setAll(false)} className="text-gray-500 hover:underline">Clear</button>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {PERMISSION_GROUPS.map((g) => {
          const keys = g.keys.map((k) => k.key);
          const on = keys.filter((k) => permissions[k]).length;
          return (
            <div key={g.group} className="border border-gray-200 rounded-xl bg-white p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-bold text-gray-800">{g.group}</span>
                <button type="button" onClick={() => toggleGroup(keys, on !== keys.length)} className="text-[11px] font-bold text-amber-700 hover:underline">
                  {on === keys.length ? 'Clear' : 'All'}
                </button>
              </div>
              <div className="space-y-1.5">
                {g.keys.map((k) => (
                  <label key={k.key} className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={!!permissions[k.key]} onChange={() => toggle(k.key)} className="mt-0.5 w-4 h-4 accent-amber-600" />
                    <span>{k.label}</span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PermissionsEditor;

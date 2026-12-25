import React, { useState } from 'react';
import { Home, Lock, X, Sparkles } from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

export default function LoginModal() {
  const { authScreenOpen, setAuthScreenOpen, demoAccounts, login, setDataMode } = useSmartHouse();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!authScreenOpen) return null;

  const submit = async (u, p) => {
    setError('');
    setLoading(true);
    try {
      await login(u, p);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-md"
        onClick={() => setAuthScreenOpen(false)}
      />

      <div className="relative z-10 w-full max-w-2xl lumi-card !bg-[#111827]/95 !border-white/10 p-6 sm:p-7 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto terminal-scroll">
        <button
          onClick={() => setAuthScreenOpen(false)}
          className="absolute right-4 top-4 h-8 w-8 rounded-xl bg-white/[0.06] hover:bg-white/15 flex items-center justify-center text-slate-300 transition"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-lumi-emerald to-teal-600 flex items-center justify-center text-white shadow-glow-emerald">
            <Home className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-white">Đăng nhập SmartHouse Portal</h2>
            <p className="text-xs text-slate-400">
              Kết nối Live MQTT với phân quyền 6 User (3 user/nhà) &amp; 1 Kỹ sư bảo trì
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(username, password);
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Tên đăng nhập (vd: nha1_bo, kysu)"
            className="rounded-xl border border-white/10 bg-[#0B1117] px-3.5 py-2.5 text-sm text-white outline-none focus:border-lumi-emerald"
            required
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mật khẩu"
            className="rounded-xl border border-white/10 bg-[#0B1117] px-3.5 py-2.5 text-sm text-white outline-none focus:border-lumi-emerald"
            required
          />
          {error && (
            <div className="sm:col-span-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-lumi-emerald hover:bg-emerald-500 text-white py-2.5 text-sm font-bold shadow-glow-emerald transition"
          >
            <Lock className="h-4 w-4" />
            {loading ? 'Đang đăng nhập...' : 'Đăng nhập Live MQTT'}
          </button>
        </form>

        {demoAccounts.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-slate-200">Chọn nhanh tài khoản demo</span>
              <span>6 User · 1 Kỹ sư</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {demoAccounts.map((acc) => {
                const isEng = acc.role === 'engineer';
                return (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.password);
                      submit(acc.username, acc.password);
                    }}
                    className={`flex items-center gap-2.5 text-left rounded-xl border p-2.5 transition ${
                      isEng
                        ? 'sm:col-span-2 lg:col-span-3 bg-gradient-to-r from-emerald-500/15 to-sky-500/15 border-emerald-400/45 hover:border-emerald-400'
                        : 'bg-white/[0.04] border-white/[0.08] hover:border-emerald-400/40'
                    }`}
                  >
                    <span className="text-xl">{acc.avatar}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{acc.displayName}</div>
                      <div className="font-mono text-[10px] text-slate-400 truncate">
                        {acc.username} / {acc.password} · {acc.roleLabel}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setDataMode('mock');
            setAuthScreenOpen(false);
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 py-2 text-xs font-semibold text-slate-300 transition"
        >
          <Sparkles className="h-3.5 w-3.5 text-lumi-emerald" />
          Tiếp tục dùng thử ngay ở chế độ Mock Demo
        </button>
      </div>
    </div>
  );
}

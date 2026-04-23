/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  LayoutDashboard, 
  ClipboardList, 
  PlusCircle, 
  Users, 
  Settings, 
  ChevronRight, 
  Calendar,
  LogOut,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  BarChartHorizontal,
  List,
  Edit,
  Save,
  X,
  Search,
  Filter
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore, 
  collection, 
  doc, 
  addDoc, 
  onSnapshot, 
  updateDoc,
  query,
  where,
  getDoc,
  setDoc,
  serverTimestamp,
  orderBy
} from 'firebase/firestore';
import { 
  getAuth, 
  signInAnonymously, 
  onAuthStateChanged 
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

// --- Firebase Initialization ---
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// --- Constants ---
const DEPARTMENTS = [
  { id: 'GM', name: '總經理室', color: 'bg-slate-800', textColor: 'text-white' },
  { id: 'SALES', name: '業務部', color: 'bg-blue-600', textColor: 'text-white' },
  { id: 'DESIGN', name: '設計部', color: 'bg-purple-600', textColor: 'text-white' },
  { id: 'ENGINEERING', name: '工務部', color: 'bg-orange-600', textColor: 'text-white' },
  { id: 'PROCUREMENT', name: '採購部', color: 'bg-emerald-600', textColor: 'text-white' },
  { id: 'STEEL', name: '鋼構部', color: 'bg-gray-600', textColor: 'text-white' }
];

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [projects, setProjects] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  // For demo: User Profile in state (normally in Firestore users collection)
  const [currentUserDept, setCurrentUserDept] = useState<any>(DEPARTMENTS[0]);

  const [authError, setAuthError] = useState<string | null>(null);
  const [profileSynced, setProfileSynced] = useState(false);

  // Auth Initialization & User Profile Setup
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      try {
        if (u) {
          setUser(u);
          // Ensure user doc exists in Firestore for RBAC (Simplified for demo)
          const userRef = doc(db, 'users', u.uid);
          const userSnap = await getDoc(userRef);
          if (!userSnap.exists()) {
            await setDoc(userRef, {
              email: u.email || 'anonymous@demo.com',
              departmentId: 'GM', // Default to GM for demo convenience
              role: 'ADMIN'
            });
            setCurrentUserDept(DEPARTMENTS[0]);
          } else {
            const data = userSnap.data();
            const dept = DEPARTMENTS.find(d => d.id === data.departmentId) || DEPARTMENTS[0];
            setCurrentUserDept(dept);
          }
          setAuthError(null);
          setProfileSynced(true);
        } else {
          try {
            setProfileSynced(false);
            await signInAnonymously(auth);
          } catch (err: any) {
            console.error("Auth error:", err);
            if (err.code === 'auth/admin-restricted-operation') {
              setAuthError(`Firebase Authentication 錯誤：匿名登入功能尚未啟用或受到限制。
              
請檢查以下設定：
1. 前往 Firebase Console -> Authentication -> Sign-in method 啟用『匿名 (Anonymous)』登入提供者。
2. 如果您啟用了 Google Cloud Identity Platform，請前往 Google Cloud Console -> Identity Platform -> Settings -> Security 確保『Allow public sign-up』(允許公開註冊) 已開啟。`);
            } else {
              setAuthError(`驗證錯誤: ${err.message}`);
            }
          }
        }
      } catch (err: any) {
        console.error("Profile sync error:", err);
      }
    });

    return () => unsubscribe();
  }, []);

  // Real-time Data Sync
  useEffect(() => {
    if (!user || !currentUserDept || !profileSynced) return;

    // Projects: Everyone can see all projects for the dashboard
    const projectsRef = collection(db, 'projects');
    const qProjects = query(projectsRef, orderBy('createdAt', 'desc'));
    const unsubProjects = onSnapshot(qProjects, (snapshot) => {
      setProjects(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      setLoading(false);
    });

    // Logs: Filter based on department (unless GM)
    const logsRef = collection(db, 'logs');
    let qLogs;
    if (currentUserDept.id === 'GM') {
      qLogs = query(logsRef, orderBy('timestamp', 'desc'));
    } else {
      qLogs = query(logsRef, where('departmentId', '==', currentUserDept.id), orderBy('timestamp', 'desc'));
    }

    const unsubLogs = onSnapshot(qLogs, (snapshot) => {
      setLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (err) => {
      console.error("Logs Load Error:", err);
      // Fallback: If rules block list/all, retry with empty or handled state
      if (err.code === 'permission-denied') {
        console.warn("Permission denied for logs list. Checking rules...");
      }
    });

    return () => {
      unsubProjects();
      unsubLogs();
    };
  }, [user, currentUserDept]);

  // Handle department switching (Demo purpose)
  const handleDeptSwitch = async (deptId: string) => {
    if (!user) return;
    try {
      setLoading(true);
      // Persist to user profile first so RBAC rules are in sync with new selection
      await updateDoc(doc(db, 'users', user.uid), {
        departmentId: deptId
      });
      const newDept = DEPARTMENTS.find(d => d.id === deptId);
      setCurrentUserDept(newDept);
    } catch (err) {
      console.error("Dept Switch Error:", err);
      alert("切換權限失敗，請檢查資料庫連線。");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async (projectData: any) => {
    try {
      await addDoc(collection(db, 'projects'), {
        ...projectData,
        status: '進行中',
        createdAt: new Date().toISOString(),
        creatorId: user.uid,
        creatorDept: currentUserDept.id
      });
      setActiveTab('dashboard');
    } catch (err: any) {
      console.error("Create Project Error:", err);
      alert(`權限不足或資料錯誤：無法建立專案 (${err.message})`);
    }
  };

  const handleAddLog = async (logData: any) => {
    try {
      if (!user) throw new Error("使用者未驗證");
      await addDoc(collection(db, 'logs'), {
        ...logData,
        timestamp: new Date().toISOString(),
        authorId: user.uid,
        departmentId: currentUserDept.id,
        departmentName: currentUserDept.name
      });
    } catch (err: any) {
      console.error("Add Log Error:", err);
      let msg = "無法新增日誌";
      if (err.code === 'permission-denied') {
        msg = "權限不足：您的部門權限不符或專案代碼無效。";
      } else if (err.message) {
        msg = err.message;
      }
      alert(`錯誤：${msg}`);
    }
  };

  const handleUpdateLog = async (logId: string, updatedData: any) => {
    try {
      await updateDoc(doc(db, 'logs', logId), updatedData);
    } catch (err) {
      alert("權限不足：無法編輯此日誌");
    }
  };

  if (authError) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-50 p-6">
        <div className="bg-white p-10 rounded-[2rem] shadow-2xl border border-rose-100 max-w-xl w-full text-center">
          <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-8">
            <AlertCircle size={40} className="text-rose-600" />
          </div>
          <h2 className="text-3xl font-black text-slate-800 mb-4 tracking-tight uppercase">系統驗證受限</h2>
          <div className="text-slate-600 mb-8 leading-relaxed text-sm font-medium whitespace-pre-wrap text-left bg-rose-50/50 p-6 rounded-2xl border border-rose-100">
            {authError}
          </div>
          
          <div className="bg-slate-900 p-6 rounded-2xl text-left text-[11px] text-slate-400 mb-8 font-mono">
            <p className="font-bold mb-3 uppercase tracking-widest text-white border-b border-white/10 pb-2">Diagnostic Summary</p>
            <ul className="space-y-2 list-none">
              <li>• Error Code: <span className="text-rose-400 font-bold">admin-restricted-operation</span></li>
              <li>• Cause: Cloud-side auth policy blocking anonymous access</li>
              <li>• Solution: Enable 'Anonymous' provider in Firebase & 'Public Sign-up' in Identity Platform</li>
            </ul>
          </div>

          <div className="flex gap-4">
            <a 
              href="https://console.firebase.google.com/" 
              target="_blank" 
              rel="noreferrer"
              className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-black text-xs hover:bg-blue-700 transition-all uppercase tracking-widest text-center"
            >
              開啟 Firebase 控制台
            </a>
            <button 
              onClick={() => window.location.reload()}
              className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black text-xs hover:bg-slate-200 transition-all uppercase tracking-widest"
            >
              重新整理
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-50">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
          className="h-12 w-12 border-4 border-blue-600 border-t-transparent rounded-full"
        />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 text-white flex flex-col border-r border-slate-200 z-20">
        <div className="p-6">
          <div className="flex items-center gap-2 mb-8">
            <div className="w-8 h-8 bg-blue-600 rounded flex items-center justify-center font-bold text-white uppercase italic">P</div>
            <h1 className="text-xl font-bold text-white tracking-tight">傳案管理系統</h1>
          </div>
          
          <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-700/50 mb-6">
            <p className="text-[10px] text-slate-500 font-bold uppercase mb-1 px-1">當前登入權限</p>
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${currentUserDept?.color}`}></span>
              <span className="text-xs font-semibold text-slate-200">{currentUserDept?.name}</span>
            </div>
          </div>

          <nav className="space-y-1">
            <NavItem active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard size={20} />} label="專案總覽看板" />
            <NavItem active={activeTab === 'logs'} onClick={() => setActiveTab('logs')} icon={<ClipboardList size={20} />} label="工作日誌管理" />
            <NavItem active={activeTab === 'initiate'} onClick={() => setActiveTab('initiate')} icon={<PlusCircle size={20} />} label="專案發起" />
            <div className="pt-4 mt-4 border-t border-slate-800">
              <NavItem active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} icon={<Settings size={20} />} label="帳號權限設定" />
            </div>
          </nav>
        </div>

        <div className="mt-auto p-4 bg-slate-800/50 border-t border-slate-800">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-slate-600 flex items-center justify-center text-white font-bold">
              {currentUserDept?.name?.charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white truncate">系統管理模式</p>
              <p className="text-[10px] text-slate-400 truncate">{currentUserDept?.name}</p>
            </div>
          </div>
          <button 
            className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors w-full p-2 text-xs font-medium"
            onClick={() => auth.signOut()}
          >
            <LogOut size={16} />
            <span>登出系統</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8 z-10 sticky top-0 shadow-sm">
          <div>
            <h2 className="text-xl font-bold text-slate-800 tracking-tight">
              {activeTab === 'dashboard' && '專案總覽看板'}
              {activeTab === 'logs' && '工作日誌歷程'}
              {activeTab === 'initiate' && '發起全新專案'}
              {activeTab === 'settings' && '系統管理中心'}
            </h2>
          </div>
          
          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-2 bg-slate-100 rounded-md px-3 py-1.5 border border-slate-200">
              <span className="text-xs font-medium text-slate-500">權限模擬:</span>
              <select 
                className="bg-transparent border-none text-sm font-bold text-blue-600 focus:ring-0 cursor-pointer p-0"
                value={currentUserDept?.id}
                onChange={(e) => handleDeptSwitch(e.target.value)}
              >
                {DEPARTMENTS.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <button className="px-4 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-md shadow-sm hover:bg-blue-700 transition-colors">
              快速發起
            </button>
          </div>
        </header>

        {/* Content Area */}
        <section className="flex-1 overflow-y-auto p-8 bg-slate-50">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              {activeTab === 'dashboard' && <DashboardView projects={projects} logs={logs} />}
              {activeTab === 'logs' && <WorkLogView projects={projects} logs={logs} userDept={currentUserDept} onAddLog={handleAddLog} onUpdateLog={handleUpdateLog} />}
              {activeTab === 'initiate' && <ProjectInitiateView onCreate={handleCreateProject} userDept={currentUserDept} />}
              {activeTab === 'settings' && <SettingsView />}
            </motion.div>
          </AnimatePresence>
        </section>
      </main>
    </div>
  );
}

// --- Sub-Components ---

const NavItem = ({ active, onClick, icon, label }: any) => (
  <button 
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-md transition-all duration-200 ${
      active 
      ? 'bg-blue-600/10 text-blue-400 font-medium border-l-2 border-blue-500' 
      : 'text-slate-400 hover:text-white hover:bg-white/5'
    }`}
  >
    <span className="shrink-0">{icon}</span>
    <span className="text-sm">{label}</span>
  </button>
);

const StatsCard = ({ title, value, icon, trend }: any) => (
  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between group">
    <div>
      <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-1">{title}</p>
      <p className="text-3xl font-bold text-slate-800 tracking-tight">{value}</p>
      {trend && <p className="text-[10px] font-semibold text-emerald-600 mt-1 flex items-center gap-1">{trend}</p>}
    </div>
    <div className="p-3 bg-slate-50 rounded-lg group-hover:bg-blue-50 transition-colors duration-300 border border-slate-100 text-slate-400 group-hover:text-blue-500">
      {icon}
    </div>
  </div>
);

// --- Dashboard & Gantt Chart View ---
const DashboardView = ({ projects, logs }: any) => {
  const [viewMode, setViewMode] = useState('list');

  const todayCount = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    return logs.filter((l: any) => l.timestamp.includes(today)).length;
  }, [logs]);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatsCard title="執行中專案" value={projects.length} icon={<Clock className="text-blue-500" />} />
        <StatsCard title="總工作日誌" value={logs.length} icon={<ClipboardList className="text-purple-500" />} />
        <StatsCard title="今日更新項目" value={todayCount} icon={<CheckCircle2 className="text-emerald-500" />} />
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col min-h-[500px]">
        <div className="p-6 border-b border-slate-200 flex flex-col md:flex-row justify-between items-start md:items-center bg-slate-50 gap-4">
          <div>
            <h3 className="font-bold text-lg text-slate-800">工程進度總覽</h3>
            <p className="text-xs text-slate-500">即時顯示各部門任務排程與當前進度</p>
          </div>
          
          <div className="flex items-center gap-4">
            <div className="hidden lg:flex gap-2 text-[10px] font-bold text-slate-500">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-blue-500 rounded-sm"></span> 已完成</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-amber-400 rounded-sm"></span> 進行中</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 bg-slate-300 rounded-sm"></span> 待執行</span>
            </div>
            
            <div className="flex bg-white rounded-md p-1 border border-slate-200">
              <button 
                onClick={() => setViewMode('list')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${viewMode === 'list' ? 'bg-blue-50 text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
              >
                <List size={14} />
              </button>
              <button 
                onClick={() => setViewMode('gantt')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${viewMode === 'gantt' ? 'bg-blue-50 text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
              >
                <BarChartHorizontal size={14} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-x-auto">
          {projects.length === 0 ? (
            <div className="py-24 text-center text-slate-400 text-sm">尚未建立任何專案。</div>
          ) : viewMode === 'list' ? (
            <ListView projects={projects} logs={logs} />
          ) : (
            <GanttView projects={projects} logs={logs} />
          )}
        </div>
      </div>
    </div>
  );
};

const ListView = ({ projects, logs }: any) => (
  <table className="w-full min-w-[900px]">
    <thead>
      <tr className="text-left text-slate-500 text-xs font-semibold bg-slate-50 border-b border-slate-200">
        <th className="py-4 px-6 border-r border-slate-200">專案序號 / 名稱</th>
        <th className="py-4 px-6 text-center border-r border-slate-200">工程狀態</th>
        <th className="py-4 px-6 border-r border-slate-200">負責部門</th>
        <th className="py-4 px-6">預計時程</th>
      </tr>
    </thead>
    <tbody className="divide-y divide-slate-100">
      {projects.map((proj: any) => {
        const projLogs = logs.filter((l: any) => l.projectCode === proj.code);
        return (
          <React.Fragment key={proj.id}>
            <tr className="bg-slate-50/30">
              <td colSpan={4} className="py-3 px-6 border-l-2 border-blue-500">
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-mono text-slate-400 font-bold">{proj.code}</span>
                  <h4 className="font-bold text-slate-800">{proj.name}</h4>
                </div>
              </td>
            </tr>
            {projLogs.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 px-10 text-xs text-slate-400 text-center italic">
                  尚未有部門回報日誌...
                </td>
              </tr>
            ) : (
              projLogs.map((log: any) => (
                <tr key={log.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-10">
                    <span className="text-sm font-medium text-slate-700">{log.taskName}</span>
                  </td>
                  <td className="py-3 px-6 text-center">
                    <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2.5 py-1 rounded">進行中</span>
                  </td>
                  <td className="py-3 px-6">
                    <p className="text-xs font-bold text-slate-600">{log.departmentName}</p>
                  </td>
                  <td className="py-3 px-6">
                    <p className="text-[10px] font-mono text-slate-500">{log.startDate} ~ {log.endDate}</p>
                  </td>
                </tr>
              ))
            )}
          </React.Fragment>
        );
      })}
    </tbody>
  </table>
);

const GanttView = ({ projects, logs }: any) => {
  const allDates = logs.flatMap((l: any) => [l.startDate, l.endDate]).filter(Boolean).map((d: any) => new Date(d).getTime());
  const now = Date.now();
  const minTime = allDates.length > 0 ? Math.min(...allDates) - (86400000 * 5) : now - (86400000 * 15); 
  const maxTime = allDates.length > 0 ? Math.max(...allDates) + (86400000 * 5) : now + (86400000 * 15);
  const totalDuration = maxTime - minTime;

  return (
    <div className="relative min-w-[900px]">
      <div className="grid grid-cols-12 bg-slate-50 border-b border-slate-200 text-slate-400 font-mono text-[10px] font-bold">
        <div className="col-span-3 p-4 border-r border-slate-200">執行部門 / 任務項目</div>
        <div className="col-span-9 p-4">
          <div className="flex justify-between px-4">
            {[0, 0.25, 0.5, 0.75, 1].map(r => (
              <span key={r}>{new Date(minTime + (totalDuration * r)).toLocaleDateString([], { month: '2-digit', day: '2-digit' })}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {projects.map((proj: any) => {
          const projLogs = logs.filter((l: any) => l.projectCode === proj.code).filter((l: any) => l.startDate && l.endDate);
          return (
            <React.Fragment key={proj.id}>
              <div className="grid grid-cols-12 items-center bg-slate-50/20">
                <div className="col-span-12 p-3 px-6 border-l-2 border-blue-500 font-bold text-sm text-slate-800">
                  {proj.name} ({proj.code})
                </div>
              </div>
              {projLogs.map((log: any) => {
                const sTime = new Date(log.startDate).getTime();
                const eTime = new Date(log.endDate).getTime();
                const left = ((Math.max(minTime, sTime) - minTime) / totalDuration) * 100;
                const width = Math.max(((Math.min(maxTime, eTime) - Math.max(minTime, sTime)) / totalDuration) * 100, 1);
                
                return (
                  <div key={log.id} className="grid grid-cols-12 items-center hover:bg-slate-50/50 transition-colors">
                    <div className="col-span-3 p-4 border-r border-slate-200">
                      <p className="text-sm font-bold text-slate-700">{log.departmentName}</p>
                      <p className="text-xs text-slate-500">{log.taskName}</p>
                    </div>
                    <div className="col-span-9 p-4 relative h-12">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${width}%` }}
                        className={`absolute top-1/2 -translate-y-1/2 h-6 bg-blue-500 rounded-full flex items-center justify-center text-[10px] text-white font-bold shadow-sm`}
                        style={{ left: `${left}%` }}
                      >
                        {width > 10 ? '進行中' : ''}
                      </motion.div>
                    </div>
                  </div>
                );
              })}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};


// --- Work Log View ---
const WorkLogView = ({ projects, logs, userDept, onAddLog, onUpdateLog }: any) => {
  const [formData, setFormData] = useState({ projectCode: '', taskName: '', details: '', startDate: '', endDate: '' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState<any>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.projectCode) return;
    onAddLog(formData);
    setFormData({ projectCode: '', taskName: '', details: '', startDate: '', endDate: '' });
  };

  const startEdit = (log: any) => {
    setEditingId(log.id);
    setEditData({
      taskName: log.taskName,
      details: log.details,
      startDate: log.startDate || '',
      endDate: log.endDate || ''
    });
  };

  const saveEdit = () => {
    onUpdateLog(editingId!, editData);
    setEditingId(null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      <div className="lg:col-span-1">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm sticky top-24">
          <h3 className="font-bold text-slate-800 mb-6 flex items-center gap-2">
            <PlusCircle size={20} className="text-blue-600" />
            新增 {userDept.name} 工作日誌
          </h3>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">關聯專案</label>
              <select 
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.projectCode}
                onChange={e => setFormData({...formData, projectCode: e.target.value})}
                required
              >
                <option value="">請選擇專案</option>
                {projects.map((p: any) => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">工作項目名稱</label>
              <input 
                type="text" 
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.taskName}
                onChange={e => setFormData({...formData, taskName: e.target.value})}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">開始日期</label>
                <input 
                  type="date" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 outline-none"
                  value={formData.startDate}
                  onChange={e => setFormData({...formData, startDate: e.target.value})}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">結束日期</label>
                <input 
                  type="date" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs focus:ring-2 focus:ring-blue-500 outline-none"
                  value={formData.endDate}
                  onChange={e => setFormData({...formData, endDate: e.target.value})}
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">細節內容</label>
              <textarea 
                rows={4}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.details}
                onChange={e => setFormData({...formData, details: e.target.value})}
              ></textarea>
            </div>
            <button className="w-full py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm">
              提交工作日誌
            </button>
          </form>
        </div>
      </div>

      <div className="lg:col-span-2 space-y-4">
        <h3 className="font-bold text-slate-800 flex items-center justify-between mb-4 px-2">
          <span>工作歷程 (總結)</span>
          <span className="text-xs text-slate-400 font-normal">{logs.length} 則紀錄</span>
        </h3>
        
        {logs.length === 0 ? (
          <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-400 text-sm">
            目前尚無日誌記錄。
          </div>
        ) : (
          logs.map((log: any) => (
            <div key={log.id} className={`bg-white p-6 rounded-xl border transition-all ${editingId === log.id ? 'border-blue-500 ring-2 ring-blue-50' : 'border-slate-200 hover:border-slate-300 shadow-sm'}`}>
              {editingId !== log.id ? (
                <>
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-bold rounded border border-slate-200 uppercase">{log.departmentName}</span>
                        <span className="text-[10px] font-mono text-slate-400">PRJ: {log.projectCode}</span>
                      </div>
                      <h4 className="font-bold text-slate-800">{log.taskName}</h4>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      { (userDept.id === 'GM' || userDept.id === log.departmentId) && (
                        <button onClick={() => startEdit(log)} className="text-slate-400 hover:text-blue-600 mb-1">
                          <Edit size={16} />
                        </button>
                      )}
                      <p className="text-[10px] text-slate-400 font-mono italic">{new Date(log.timestamp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
                    </div>
                  </div>
                  <div className="text-sm text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100 whitespace-pre-wrap leading-relaxed">
                    {log.details || "無細部描述。"}
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-[10px] font-bold text-slate-400">
                    <Calendar size={12} />
                    <span>時程: {log.startDate} ~ {log.endDate}</span>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h4 className="font-bold text-blue-600 text-sm">編輯日誌內容</h4>
                  </div>
                  <input 
                    type="text" className="w-full p-2 text-sm rounded border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none"
                    value={editData.taskName} onChange={e => setEditData({...editData, taskName: e.target.value})}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <input 
                      type="date" className="w-full p-2 text-xs rounded border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none"
                      value={editData.startDate} onChange={e => setEditData({...editData, startDate: e.target.value})}
                    />
                    <input 
                      type="date" className="w-full p-2 text-xs rounded border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none"
                      value={editData.endDate} onChange={e => setEditData({...editData, endDate: e.target.value})}
                    />
                  </div>
                  <textarea 
                    rows={3} className="w-full p-2 text-sm rounded border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none"
                    value={editData.details} onChange={e => setEditData({...editData, details: e.target.value})}
                  ></textarea>
                  <div className="flex justify-end gap-2">
                    <button onClick={() => setEditingId(null)} className="px-4 py-1.5 text-xs font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 rounded transition-all">取消</button>
                    <button onClick={saveEdit} className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded transition-all shadow-sm">儲存變更</button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

const ProjectInitiateView = ({ onCreate, userDept }: any) => {
  const [formData, setFormData] = useState({ name: '', code: '', startDate: '', endDate: '', client: '' });
  const [submitting, setSubmitting] = useState(false);

  const canCreate = userDept.id === 'GM' || userDept.id === 'SALES';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await onCreate(formData);
    setSubmitting(false);
  };

  return (
    <div className="max-w-2xl mx-auto py-10">
      <div className="bg-white p-10 rounded-xl shadow-sm border border-slate-200">
        <div className="mb-8">
          <h3 className="text-2xl font-bold text-slate-800 mb-2">發起新專案</h3>
          <p className="text-slate-500 text-sm font-medium">系統化管理工程項目。啟動後將產生唯一識別代碼。</p>
        </div>
        
        {!canCreate ? (
          <div className="p-10 bg-slate-50 border border-slate-200 rounded-lg flex flex-col items-center text-center">
            <AlertCircle size={48} className="text-slate-300 mb-4" />
            <h4 className="text-lg font-bold text-slate-800">權限不足</h4>
            <p className="text-slate-500 text-sm mt-2">僅「總經理室」或「業務部」具備發起新專案的權限。</p>
          </div>
        ) : (
          <form className="space-y-6" onSubmit={handleSubmit}>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">專案名稱</label>
                <input 
                  type="text" 
                  placeholder="例如：台中電廠建置案"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  required
                />
              </div>
              
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">專案代碼</label>
                  <input 
                    type="text" 
                    placeholder="PRJ-2024-001"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none"
                    value={formData.code}
                    onChange={e => setFormData({...formData, code: e.target.value})}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">業主單位</label>
                  <input 
                    type="text" 
                    placeholder="客戶名稱..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    value={formData.client}
                    onChange={e => setFormData({...formData, client: e.target.value})}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">啟動日期</label>
                  <input type="date" value={formData.startDate} className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none" onChange={e => setFormData({...formData, startDate: e.target.value})} required />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">預計完工日</label>
                  <input type="date" value={formData.endDate} className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none" onChange={e => setFormData({...formData, endDate: e.target.value})} required />
                </div>
              </div>
            </div>
            
            <button 
              disabled={submitting}
              className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold text-sm hover:bg-blue-700 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-sm"
            >
              <PlusCircle size={18} /> 
              {submitting ? '建立中...' : '確認建立專案'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

const SettingsView = () => (
  <div className="max-w-4xl mx-auto py-10">
    <div className="bg-white rounded-xl p-8 border border-slate-200 shadow-sm relative overflow-hidden">
      <div className="flex items-center gap-4 mb-8 pb-6 border-b border-slate-100">
        <div className="w-12 h-12 rounded-lg bg-blue-600 flex items-center justify-center shadow-md">
           <Users size={24} className="text-white" />
        </div>
        <div>
          <h3 className="text-xl font-bold text-slate-800">帳號權限矩陣 (RBAC)</h3>
          <p className="text-xs text-slate-400 font-medium">系統各部門權限與資料隔離設定</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="text-xs font-bold text-slate-500 border-b border-slate-100 bg-slate-50/50">
              <th className="py-4 px-6">部門角色</th>
              <th className="py-4 px-6 text-center">專案發起</th>
              <th className="py-4 px-6 text-center">日誌編輯</th>
              <th className="py-4 px-6 text-center">跨部檢視</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {DEPARTMENTS.map(dept => (
              <tr key={dept.id} className="hover:bg-slate-50/50 transition-colors">
                <td className="py-4 px-6">
                  <div className="flex items-center gap-3">
                    <span className={`w-2.5 h-2.5 rounded-full ${dept.color}`}></span>
                    <span className="font-bold text-sm text-slate-700">{dept.name}</span>
                  </div>
                </td>
                <td className="py-4 px-6 text-center">
                  {dept.id === 'GM' || dept.id === 'SALES' ? '✅' : '❌'}
                </td>
                <td className="py-4 px-6 text-center">
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded">
                    {dept.id === 'GM' ? '全域管控' : '僅限本部'}
                  </span>
                </td>
                <td className="py-4 px-6 text-center">
                  {dept.id === 'GM' ? '✅' : '❌'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      
      <div className="mt-8 p-6 bg-slate-50 rounded-lg border border-slate-200">
        <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2 mb-2">
          <ShieldCheck size={16} className="text-blue-600" />
          系統安全聲明
        </h4>
        <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
          目前系統權限將由 Firestore Security Rules 強制執行。跨部門日誌除非具備總經理權限，否則資料實體隔離。任何未經授權的跨部查詢將會被資料庫層級自動封鎖。
        </p>
      </div>
    </div>
  </div>
);

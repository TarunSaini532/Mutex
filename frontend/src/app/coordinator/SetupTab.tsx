'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '@/store';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, AlertCircle, Database, Shield, LayoutGrid, Users, Play, ChevronRight, FileUp, Loader2 } from 'lucide-react';
import { Modal } from '@/components/Modal';
import Papa from 'papaparse';

export default function SetupTab({ driveId: propDriveId, driveStatus: propDriveStatus, initialDriveData }: { driveId?: string, driveStatus?: string, initialDriveData?: any }) {
  const { auth } = useAppStore();
  const [currentStep, setCurrentStep] = useState(0);
  const [allDrives, setAllDrives] = useState<any[]>([]);
  const [driveId, setDriveId] = useState(() => propDriveId || '');
  const [driveStatus, setDriveStatus] = useState<string>(() => propDriveStatus || 'setup');

  const [showStartNewModal, setShowStartNewModal] = useState(false);
  
  const [showEndDriveModal, setShowEndDriveModal] = useState(false);
  const [isEndingDrive, setIsEndingDrive] = useState(false);
  const [endDriveError, setEndDriveError] = useState('');
  const [endDriveConfirmationText, setEndDriveConfirmationText] = useState('');

  const isReadOnly = driveStatus === 'live' || driveStatus === 'ended';

  useEffect(() => {
    if (initialDriveData) {
      const active = initialDriveData;
      setDriveId(active.id);
      setDriveStatus(active.driveStatus);
      if (active._count) setStats(active._count);
      
      if (active.roles && active.roles.length > 0) {
        setRoleId(active.roles[0].id);
        setRoleName(active.roles[0].name);
      }
      if (active.rounds && active.rounds.length > 0) {
        setRoundsConfig(active.rounds.map((r: any) => ({ 
          name: r.name, 
          isFinal: r.isFinal, 
          panelCount: active.panels ? active.panels.filter((p: any) => p.roundId === r.id).length || 1 : 1 
        })));
        setCreatedRounds(active.rounds);
      }
      if (active.panels && active.panels.length > 0) {
        setPanelsConfig(active.panels.map((p: any) => ({ label: p.label, roundId: p.roundId })));
        setCreatedPanels(active.panels);
      }

      if (active.driveStatus === 'live') {
        setCurrentStep(6); // System is live, jump to End Drive controls
      } else if (active.driveStatus === 'setup') {
        if (active._count?.students > 0 || active._count?.interviewers > 0) setCurrentStep(6);
        else if (active._count?.panels > 0) setCurrentStep(5);
        else if (active._count?.rounds > 0) setCurrentStep(4);
        else if (active._count?.roles > 0) setCurrentStep(3);
        else setCurrentStep(2); // Jump to Step 2 if drive exists but no role
      }
    } else {
      // Should not be reached with new routing, but safe fallback
      setCurrentStep(0);
    }
  }, [initialDriveData]);

  // Remove localstorage persistence since it's now in the URL

  // Form States
  const [roleName, setRoleName] = useState('Software Engineer');
  const [panel1Label, setPanel1Label] = useState('Tech Panel 1');
  const [panel2Label, setPanel2Label] = useState('HR Panel 1');

  // Server Entities
  const [roleId, setRoleId] = useState('');
  
  // Dynamic Rounds
  const [roundsConfig, setRoundsConfig] = useState<{name: string, isFinal: boolean, panelCount: number}[]>([
    { name: 'Technical', isFinal: false, panelCount: 1 },
    { name: 'HR', isFinal: true, panelCount: 1 }
  ]);
  const [createdRounds, setCreatedRounds] = useState<{id: string, name: string}[]>([]);
  
  // Dynamic Panels
  const [panelsConfig, setPanelsConfig] = useState<{label: string}[]>([]);
  const [createdPanels, setCreatedPanels] = useState<{id: string, label: string}[]>([]);
  
  // Stats for sidebar
  const [stats, setStats] = useState({ roles: 0, rounds: 0, panels: 0, interviewers: 0, students: 0 });

  const [logs, setLogs] = useState<{message: string, type: 'success' | 'error'}[]>([]);

  const addLog = (msg: string, type: 'success' | 'error') => {
    setLogs(prev => [...prev, { message: msg, type }]);
  };

  const getHeaders = () => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${auth.token}`
  });

  const maxAllowedStep = useMemo(() => {
    if (driveStatus === 'live' || driveStatus === 'ended') return 6;
    if (stats.students > 0 || stats.interviewers > 0) return 6;
    if (stats.panels > 0) return 5;
    if (stats.rounds > 0) return 4;
    if (stats.roles > 0) return 3;
    if (driveId) return 2;
    return 1;
  }, [driveStatus, stats, driveId]);

  const advance = (target: number) => {
    if (target <= maxAllowedStep + 1) setCurrentStep(target);
  };

  const handleStepClick = (step: number) => {
    if (step <= maxAllowedStep) {
      setCurrentStep(step);
    }
  };

  const stepIsClickable = (step: number) => step <= maxAllowedStep;

  const startNewDrive = () => {
    setDriveId('');
    setDriveStatus('setup');
    setRoleId('');
    setRoundsConfig([{ name: 'Technical', isFinal: false, panelCount: 1 }, { name: 'HR', isFinal: true, panelCount: 1 }]);
    setCreatedRounds([]);
    setPanelsConfig([]);
    setCreatedPanels([]);
    setStats({ roles: 0, rounds: 0, panels: 0, interviewers: 0, students: 0 });
    setCurrentStep(1);
    setShowStartNewModal(false);
  };

  // Steps Logic
  const createDrive = async () => {
    try {
      const res = await fetch('http://localhost:3001/api/setup/drives', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ date: new Date().toISOString() })
      });
      const data = await res.json();
      if (data.success) {
        setDriveId(data.data.id);
        addLog(`Drive Created successfully`, 'success');
        advance(2);
      } else {
        addLog(data.error, 'error');
      }
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const createRole = async () => {
    const isUpdate = stats.roles > 0 && roleId;
    if (isUpdate && !window.confirm('You are updating an existing role. Proceed?')) return;
    try {
      const res = await fetch(`http://localhost:3001/api/setup/roles${isUpdate ? `/${roleId}` : ''}`, {
        method: isUpdate ? 'PUT' : 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ driveId, name: roleName })
      });
      const data = await res.json();
      if (data.success) {
        setRoleId(data.data.id);
        if (!isUpdate) setStats(s => ({ ...s, roles: 1 }));
        addLog(`Role ${isUpdate ? 'Updated' : 'Created'}: ${data.data.name}`, 'success');
        setCurrentStep(3);
      } else addLog(data.error, 'error');
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const createRounds = async () => {
    const isUpdate = stats.rounds > 0;
    if (isUpdate && !window.confirm('Warning: You are rewriting rounds. Existing panels may be orphaned. Proceed?')) return;

    const finalCount = roundsConfig.filter(r => r.isFinal).length;
    if (finalCount !== 1) {
      return addLog('You must designate exactly one round as the Final Round.', 'error');
    }
    try {
      const res = await fetch(`http://localhost:3001/api/setup/drives/${driveId}/rounds`, {
        method: 'PUT', headers: getHeaders(),
        body: JSON.stringify({ roleId, rounds: roundsConfig })
      });
      const data = await res.json();
      if (!data.success) return addLog(data.error, 'error');
      
      setCreatedRounds(data.data);
      // Removed setPanelsConfig(...) since we no longer use panelsConfig as an array of labels
      setStats(s => ({ ...s, rounds: data.data.length }));
      addLog(`${isUpdate ? 'Updated' : 'Provisioned'} ${data.data.length} Rounds`, 'success');
      setCurrentStep(4);
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const createPanels = async () => {
    const isUpdate = stats.panels > 0;
    if (isUpdate && !window.confirm('Warning: You are rewriting panels. Data mappings might be lost. Proceed?')) return;
    try {
      const generatedPanels = [];
      for (let i = 0; i < roundsConfig.length; i++) {
        // Match by name rather than index to prevent staleness if user navigates via sidebar without syncing
        const roundId = createdRounds.find((r: any) => r.name === roundsConfig[i].name)?.id;
        const count = roundsConfig[i].panelCount || 1;
        
        if (!roundId) {
          // If they added a new round but bypassed the createRounds step, we can't create panels for it
          console.warn(`Round ${roundsConfig[i].name} has no backend ID. Skipping panel generation.`);
          continue; 
        }

        for (let j = 0; j < count; j++) {
          generatedPanels.push({ label: `${roundsConfig[i].name} - Panel ${j + 1}`, roundId });
        }
      }

      const res = await fetch(`http://localhost:3001/api/setup/drives/${driveId}/panels`, {
        method: 'PUT', headers: getHeaders(),
        body: JSON.stringify({ roleId, panels: generatedPanels })
      });
      const data = await res.json();
      if (!data.success) return addLog(data.error, 'error');
      
      setCreatedPanels(data.data);
      setStats(s => ({ ...s, panels: data.data.length }));
      addLog(`${isUpdate ? 'Updated' : 'Provisioned'} Panels successfully`, 'success');
      setCurrentStep(5);
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const [intCsvText, setIntCsvText] = useState('name,company,password\nTechInt,TechCorp,password123\nHRInt,HRCorp,password123');
  const [stuCsvText, setStuCsvText] = useState('rollNo,name\n21BCS100,Alice\n21BCS101,Bob');
  const [createdInterviewers, setCreatedInterviewers] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({}); // panelId -> interviewerId

  const importData = async () => {
    if ((stats.students > 0 || stats.interviewers > 0) && !window.confirm('Warning: Data has already been imported. Proceeding will append this data to the existing setup. Proceed?')) {
      return;
    }
    try {
      // Parse Interviewers
      const intParsed = Papa.parse(intCsvText, { header: true, skipEmptyLines: true }).data as any[];
      const interviewersToImport = intParsed.map(i => {
        return {
          driveId,
          name: i.name,
          company: i.company,
          password: i.password
        };
      });

      const resInt = await fetch('http://localhost:3001/api/setup/interviewers/bulk', {
        method: 'POST', headers: getHeaders(), body: JSON.stringify({ driveId, interviewers: interviewersToImport })
      });
      const dataInt = await resInt.json();
      if (dataInt.success) {
        setCreatedInterviewers(dataInt.data);
        setStats(s => ({ ...s, interviewers: dataInt.data.length }));
        addLog(`Imported ${dataInt.data.length} interviewers`, 'success');
      } else return addLog(dataInt.error, 'error');

      // Parse Students
      const stuParsed = Papa.parse(stuCsvText, { header: true, skipEmptyLines: true }).data as any[];
      const studentsToImport = stuParsed.map(s => {
        const email = s.email || s.Email || null;
        if (email && !email.includes('@')) {
          addLog(`Warning: Invalid email format for ${s.rollNo}: ${email}`, 'error');
        }
        return {
          rollNo: s.rollNo,
          name: s.name,
          email,
          supersetId: s.supersetId || s['Superset ID'] || null,
          roleId,
          currentRoundId: createdRounds.length > 0 ? createdRounds[0].id : ''
        };
      });

      const resStu = await fetch('http://localhost:3001/api/setup/students/bulk', {
        method: 'POST', headers: getHeaders(), body: JSON.stringify({ driveId, students: studentsToImport })
      });
      const dataStu = await resStu.json();
      if (dataStu.success) {
        setStats(s => ({ ...s, students: dataStu.data.length }));
        addLog(`Imported ${dataStu.data.length} students`, 'success');
        setCurrentStep(6);
      } else return addLog(dataStu.error, 'error');

    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const saveAssignments = async () => {
    try {
      const payload = Object.entries(assignments).map(([panelId, interviewerId]) => ({
        panelId, interviewerId
      }));
      const res = await fetch(`http://localhost:3001/api/setup/drives/${driveId}/panels/assignments`, {
        method: 'PUT', headers: getHeaders(), body: JSON.stringify({ assignments: payload })
      });
      const data = await res.json();
      if (data.success) {
        addLog('Saved interviewer assignments', 'success');
        advance(7);
      } else addLog(data.error, 'error');
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const startDrive = async () => {
    try {
      const res = await fetch(`http://localhost:3001/api/setup/drives/${driveId}/status`, {
        method: 'PUT', headers: getHeaders(), body: JSON.stringify({ driveStatus: 'live' })
      });
      const data = await res.json();
      if (data.success) {
        addLog(`Drive is now LIVE`, 'success');
        setDriveStatus('live');
      } else addLog(data.error, 'error');
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const confirmEndDrive = async () => {
    if (endDriveConfirmationText !== 'END DRIVE') return;
    setIsEndingDrive(true);
    setEndDriveError('');
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch(`http://localhost:3001/api/setup/drives/${driveId}/status`, {
        method: 'PUT', 
        headers: getHeaders(), 
        body: JSON.stringify({ driveStatus: 'ended' }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      const data = await res.json();
      if (data.success) {
        addLog(`Drive is now ENDED (Holds auto-rejected, Summary generation started)`, 'success');
        setDriveStatus('ended');
        setShowEndDriveModal(false);
      } else {
        setEndDriveError(data.error || 'Failed to end drive.');
        addLog(data.error, 'error');
      }
    } catch (e: any) { 
      clearTimeout(timeoutId);
      if (e.name === 'AbortError') {
        setEndDriveError('Request timed out after 15 seconds.');
        addLog('Request timed out', 'error');
      } else {
        setEndDriveError(e.message || 'Network error occurred.');
        addLog(e.message, 'error'); 
      }
    } finally {
      setIsEndingDrive(false);
    }
  };

  if (driveStatus === 'live') {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <LiveAdditionsPanel 
          driveId={driveId} 
          roles={[{ id: roleId, name: roleName }]} 
          rounds={createdRounds} 
          panels={createdPanels}
          addLog={addLog}
          getHeaders={getHeaders}
          refreshState={() => window.location.reload()}
        />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto flex gap-8">
      {/* Sidebar Wizard Navigation & Summary */}
      <div className="w-64 shrink-0 space-y-6">
        <div className="bg-black/60 backdrop-blur-xl border border-white/5 rounded-lg p-5">
          <h3 className="text-zinc-400 font-mono uppercase tracking-widest text-xs mb-4">Drive Composition</h3>
          <ul className="space-y-3 font-mono text-sm">
            <li className="flex justify-between"><span className="text-zinc-500">Roles</span> <span className="text-white">{stats.roles}</span></li>
            <li className="flex justify-between"><span className="text-zinc-500">Rounds</span> <span className="text-white">{stats.rounds}</span></li>
            <li className="flex justify-between"><span className="text-zinc-500">Panels</span> <span className="text-white">{stats.panels}</span></li>
            <li className="flex justify-between"><span className="text-zinc-500">Interviewers</span> <span className="text-white">{stats.interviewers}</span></li>
            <li className="flex justify-between"><span className="text-zinc-500">Students</span> <span className="text-white">{stats.students}</span></li>
          </ul>
        </div>
        
        <div className="space-y-1">
          {[
            { step: 1, label: 'Initialization' },
            { step: 2, label: 'Role Provisioning' },
            { step: 3, label: 'Rounds Setup' },
            { step: 4, label: 'Panel Assignment' },
            { step: 5, label: 'Data Import' },
            { step: 6, label: 'Launch' },
          ].map(s => (
            <div key={s.step} onClick={() => handleStepClick(s.step)} className={`px-4 py-3 rounded flex items-center gap-3 transition-colors ${stepIsClickable(s.step) ? 'cursor-pointer hover:bg-white/5' : ''} ${currentStep === s.step ? 'bg-[#06B6D4]/10 text-[#06B6D4] border border-[#06B6D4]/30' : currentStep > s.step ? 'text-emerald-400' : 'text-zinc-600'}`}>
              {currentStep > s.step ? <CheckCircle size={16} /> : <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center text-[10px] ${currentStep === s.step ? 'border-[#06B6D4]' : 'border-zinc-700'}`}>{s.step}</div>}
              <span className="font-medium text-sm">{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 space-y-6">
        <header className="mb-6">
          <h2 className="text-3xl font-medium tracking-tight text-white drop-shadow-sm">System Setup</h2>
          <p className="text-[#06B6D4] text-xs font-mono tracking-widest uppercase mt-1">Guided Drive Configuration</p>
        </header>

        <div className="bg-black/40 backdrop-blur-xl border border-white/5 rounded-lg p-6 shadow-xl relative min-h-[400px]">
          <AnimatePresence mode="wait">
            
            {/* Step 1 */}
            {currentStep === 1 && (
              <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                <h3 className="text-xl text-white font-medium mb-4 flex items-center gap-2"><Database className="text-[#06B6D4]" /> Initialize Drive</h3>
                <p className="text-zinc-400 text-sm mb-6">Create a new isolated drive environment for today's placement sessions.</p>
                {!isReadOnly && <button data-testid="btn-create-drive" onClick={createDrive} className="btn-primary">Create New Drive Instance</button>}
              </motion.div>
            )}

            {/* Step 2 */}
            {currentStep === 2 && (
              <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                <h3 className="text-xl text-white font-medium mb-4 flex items-center gap-2"><Shield className="text-[#06B6D4]" /> Role Provisioning</h3>
                <p className="text-zinc-400 text-sm mb-6">Define the primary hiring role for this drive.</p>
                <input disabled={isReadOnly} data-testid="input-role-name" type="text" value={roleName} onChange={e => setRoleName(e.target.value)} className="input-field w-full max-w-md disabled:opacity-50" placeholder="Role Name (e.g. Software Engineer)" />
                <div>
                  {!isReadOnly && (
                    <button data-testid="btn-create-role" onClick={createRole} className="btn-primary mt-4">
                      {stats.roles > 0 ? 'Save Changes' : 'Confirm Role'}
                    </button>
                  )}
                  {stats.roles > 0 && (
                    <button onClick={() => setCurrentStep(3)} className="text-[#06B6D4] ml-6 text-xs font-mono tracking-widest uppercase hover:underline">
                      Proceed to Next Step &rarr;
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 3 */}
            {currentStep === 3 && (
              <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                <h3 className="text-xl text-white font-medium mb-4 flex items-center gap-2"><LayoutGrid className="text-[#06B6D4]" /> Rounds Setup</h3>
                <p className="text-zinc-400 text-sm mb-6">Configure the rounds for this drive. The last round must be marked as final.</p>
                <div className="space-y-3 max-w-lg">
                  {roundsConfig.map((rc, i) => (
                    <div key={i} className="flex gap-4 items-center">
                      <input disabled={isReadOnly} type="text" value={rc.name} onChange={e => { const newR = [...roundsConfig]; newR[i].name = e.target.value; setRoundsConfig(newR); }} className="input-field flex-1 disabled:opacity-50" placeholder="Round Name" />
                      <label className="flex items-center gap-2 text-zinc-300 text-sm shrink-0">
                        <input disabled={isReadOnly} type="radio" name="finalRound" checked={rc.isFinal} onChange={() => { const newR = roundsConfig.map((r, idx) => ({ ...r, isFinal: idx === i })); setRoundsConfig(newR); }} /> Final Round
                      </label>
                      {!isReadOnly && <button onClick={() => setRoundsConfig(roundsConfig.filter((_, idx) => idx !== i))} className="text-red-500 text-xs shrink-0 uppercase tracking-widest font-mono">Remove</button>}
                    </div>
                  ))}
                  {!isReadOnly && <button onClick={() => setRoundsConfig([...roundsConfig, { name: `Round ${roundsConfig.length + 1}`, isFinal: false, panelCount: 1 }])} className="text-[#06B6D4] text-xs font-mono uppercase tracking-widest mt-2 block">+ Add Round</button>}
                </div>
                <div className="mt-6 flex items-center">
                  {!isReadOnly && (
                    <button data-testid="btn-create-rounds" onClick={createRounds} className="btn-primary">
                      {stats.rounds > 0 ? 'Save Changes' : `Provision ${roundsConfig.length} Rounds`}
                    </button>
                  )}
                  {stats.rounds > 0 && (
                    <button onClick={() => setCurrentStep(4)} className="text-[#06B6D4] ml-6 text-xs font-mono tracking-widest uppercase hover:underline">
                      Proceed to Next Step &rarr;
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 4 */}
            {currentStep === 4 && (
              <motion.div key="step4" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                <h3 className="text-xl text-white font-medium mb-4 flex items-center gap-2"><LayoutGrid className="text-[#06B6D4]" /> Panel Assignment</h3>
                <p className="text-zinc-400 text-sm mb-6">Define the number of panels needed for each round. Interchangeable panels will be auto-generated.</p>
                <div className="space-y-4 max-w-lg">
                  {createdRounds.map((r, i) => (
                    <div key={r.id} className="space-y-1">
                      <label className="text-xs text-zinc-500 font-mono">Round {i+1}: {r.name} (Panels count)</label>
                      <input disabled={isReadOnly} type="number" min="1" value={roundsConfig[i]?.panelCount || 1} onChange={e => { const newR = [...roundsConfig]; newR[i].panelCount = parseInt(e.target.value, 10) || 1; setRoundsConfig(newR); }} className="input-field w-full disabled:opacity-50" placeholder="1" />
                    </div>
                  ))}
                </div>
                <div className="mt-6 flex items-center">
                  {!isReadOnly && (
                    <button data-testid="btn-create-panels" onClick={createPanels} className="btn-primary">
                      {stats.panels > 0 ? 'Save Changes' : 'Create Panels'}
                    </button>
                  )}
                  {stats.panels > 0 && (
                    <button onClick={() => setCurrentStep(5)} className="text-[#06B6D4] ml-6 text-xs font-mono tracking-widest uppercase hover:underline">
                      Proceed to Next Step &rarr;
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 5 */}
            {currentStep === 5 && (
              <motion.div key="step5" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
                <h3 className="text-xl text-white font-medium flex items-center gap-2"><FileUp className="text-[#06B6D4]" /> Bulk Data Import (CSV)</h3>
                <p className="text-zinc-400 text-sm">Paste CSV data below. Interviewers will automatically map to the panels you named above.</p>
                
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-xs text-zinc-400 uppercase tracking-widest font-mono">Interviewers CSV (name,company,password,panel)</label>
                    <textarea disabled={isReadOnly} data-testid="input-interviewers" value={intCsvText} onChange={e => setIntCsvText(e.target.value)} className="input-field w-full h-48 font-mono text-xs whitespace-pre disabled:opacity-50" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-zinc-400 uppercase tracking-widest font-mono">Students CSV (rollNo,name)</label>
                    <textarea disabled={isReadOnly} data-testid="input-students" value={stuCsvText} onChange={e => setStuCsvText(e.target.value)} className="input-field w-full h-48 font-mono text-xs whitespace-pre disabled:opacity-50" />
                  </div>
                </div>

                {!isReadOnly && <button data-testid="btn-import-data" onClick={importData} className="btn-primary w-full max-w-md justify-center">Validate & Import Data</button>}
              </motion.div>
            )}

            {/* Step 6: Visual Assignment */}
            {currentStep === 6 && (
              <motion.div key="step6" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
                <h3 className="text-xl text-white font-medium flex items-center gap-2"><LayoutGrid className="text-[#06B6D4]" /> Visual Interviewer Assignment</h3>
                <p className="text-zinc-400 text-sm mb-4">Assign imported interviewers to panels. You must map each panel to an interviewer before going live.</p>
                <div className="space-y-8 max-h-[60vh] overflow-y-auto pr-4">
                  {createdRounds.map((round, rIndex) => {
                    const roundPanels = createdPanels.filter(p => p.roundId === round.id);
                    return (
                      <div key={round.id} className="space-y-3 bg-white/5 p-4 rounded border border-white/10">
                        <h4 className="text-white font-medium text-lg">Round {rIndex + 1}: {round.name}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {roundPanels.map((panel, pIndex) => (
                            <div key={panel.id} className="space-y-2">
                              <label className="text-xs text-zinc-400 font-mono block">{panel.label}</label>
                              <div className="flex flex-col gap-2">
                                <select 
                                  value={assignments[panel.id] || ''} 
                                  onChange={e => setAssignments({ ...assignments, [panel.id]: e.target.value })}
                                  className="w-full bg-black/40 border border-white/10 rounded p-2 text-white focus:border-[#06B6D4] focus:outline-none"
                                >
                                  <option value="">Select Interviewer...</option>
                                  {createdInterviewers.map(inv => (
                                    <option key={inv.id} value={inv.id}>{inv.name} ({inv.company})</option>
                                  ))}
                                </select>
                                {rIndex > 0 && (
                                  <button 
                                    onClick={() => {
                                      // Find previous round's equivalent panel by index
                                      const prevRound = createdRounds[rIndex - 1];
                                      const prevRoundPanels = createdPanels.filter(p => p.roundId === prevRound.id);
                                      const prevPanel = prevRoundPanels[pIndex];
                                      if (prevPanel && assignments[prevPanel.id]) {
                                        setAssignments({ ...assignments, [panel.id]: assignments[prevPanel.id] });
                                      }
                                    }}
                                    className="text-xs text-[#06B6D4] text-left hover:underline"
                                  >
                                    Same as Round {rIndex}, Panel {pIndex + 1}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {!isReadOnly && <button data-testid="btn-save-assignments" onClick={saveAssignments} className="btn-primary w-full justify-center mt-4">Save Assignments</button>}
              </motion.div>
            )}

            {/* Step 7 */}
            {currentStep === 7 && (
              <motion.div key="step7" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6 text-center py-10">
                <div className="w-16 h-16 bg-[#06B6D4]/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-[#06B6D4]/50 shadow-[0_0_30px_rgba(6,182,212,0.3)]">
                  <CheckCircle size={32} className="text-[#06B6D4]" />
                </div>
                <h3 className="text-3xl text-white font-medium">Drive Provisioned Successfully</h3>
                <p className="text-zinc-400 max-w-md mx-auto">The drive is ready. Start the drive to allow interviewers and students to interact.</p>
                
                <div className="flex gap-4 justify-center mt-8">
                  {driveStatus !== 'live' && driveStatus !== 'ended' && (
                    <button onClick={startDrive} data-testid="btn-start-drive" className="bg-[#06B6D4] hover:bg-[#0891b2] text-[#09090b] font-bold px-8 py-4 transition-colors flex items-center justify-center gap-2 rounded shadow-[0_0_20px_rgba(6,182,212,0.4)]">
                      <Play size={18} /> INITIATE DRIVE (GO LIVE)
                    </button>
                  )}
                  {driveStatus === 'live' && (
                    <button onClick={() => setShowEndDriveModal(true)} data-testid="btn-end-drive" className="bg-red-950 hover:bg-red-900 border border-red-900 text-red-500 font-bold px-8 py-4 transition-colors rounded">
                      END DRIVE
                    </button>
                  )}
                  {driveStatus === 'ended' && (
                    <div className="text-red-400 font-mono text-sm p-4 border border-red-900/50 bg-red-950/20 rounded">
                      Drive is ENDED. Summaries generated.
                    </div>
                  )}
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

        {/* Logs Window */}
        <div className="bg-black/60 backdrop-blur-xl border border-white/10 rounded-lg p-4 h-32 overflow-y-auto font-mono text-xs shadow-2xl">
          <div className="space-y-1">
            {logs.map((log, i) => (
              <div key={i} className={`flex items-center gap-2 ${log.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                {log.type === 'success' ? <CheckCircle size={12} /> : <AlertCircle size={12} />}
                {log.message}
              </div>
            ))}
            {logs.length === 0 && <div className="text-zinc-700 italic">System ready...</div>}
          </div>
        </div>
      </div>

      <style jsx>{`
        .input-field {
          background: rgba(0,0,0,0.4);
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 0.375rem;
          padding: 0.75rem 1rem;
          color: white;
          transition: all 0.2s;
        }
        .input-field:focus {
          outline: none;
          border-color: rgba(6,182,212,0.5);
          box-shadow: 0 0 0 2px rgba(6,182,212,0.1);
        }
        .btn-primary {
          background: rgba(6,182,212,0.1);
          color: #06B6D4;
          border: 1px solid rgba(6,182,212,0.3);
          border-radius: 0.375rem;
          padding: 0.75rem 1.5rem;
          font-weight: 500;
          transition: all 0.2s;
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
        }
        .btn-primary:hover:not(:disabled) {
          background: rgba(6,182,212,0.2);
          box-shadow: 0 0 15px rgba(6,182,212,0.2);
        }
        .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
      `}</style>

      {/* Start New Drive Modal */}
      <Modal
        isOpen={showStartNewModal}
        onClose={() => setShowStartNewModal(false)}
        title="Start New Drive"
        footer={
          <>
            <button onClick={() => setShowStartNewModal(false)} className="px-4 py-2 rounded text-zinc-300 hover:bg-white/5 transition-colors">
              Cancel
            </button>
            <button onClick={startNewDrive} className="px-4 py-2 rounded bg-[#06B6D4] hover:bg-[#0891b2] text-[#09090b] font-bold transition-colors">
              Start New Setup
            </button>
          </>
        }
      >
        <p>Are you sure you want to abandon the current view and start a new drive setup?</p>
      </Modal>

      {/* End Drive Modal */}
      <Modal
        isOpen={showEndDriveModal}
        onClose={() => {
          if (!isEndingDrive) {
            setShowEndDriveModal(false);
            setEndDriveConfirmationText('');
            setEndDriveError('');
          }
        }}
        title="End Placement Drive"
        footer={
          <>
            <button 
              onClick={() => {
                setShowEndDriveModal(false);
                setEndDriveConfirmationText('');
                setEndDriveError('');
              }} 
              disabled={isEndingDrive}
              className="px-4 py-2 rounded text-zinc-300 hover:bg-white/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button 
              onClick={confirmEndDrive}
              disabled={endDriveConfirmationText !== 'END DRIVE' || isEndingDrive}
              className="px-4 py-2 rounded bg-red-600 hover:bg-red-700 text-white font-bold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isEndingDrive && <Loader2 size={16} className="animate-spin" />}
              {isEndingDrive ? 'Ending Drive...' : 'Confirm End Drive'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-red-400 font-medium">WARNING: This action is destructive and irreversible.</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>All active sessions will be terminated.</li>
            <li>Any pending decisions will be automatically rejected.</li>
            <li>AI summaries will be generated for all candidates.</li>
          </ul>
          
          <div className="mt-6">
            <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">
              Type "END DRIVE" to confirm
            </label>
            <input 
              type="text" 
              value={endDriveConfirmationText}
              onChange={(e) => setEndDriveConfirmationText(e.target.value)}
              disabled={isEndingDrive}
              className="w-full bg-black/40 border border-red-900/50 rounded p-3 text-white focus:outline-none focus:border-red-500 font-mono disabled:opacity-50"
              placeholder="END DRIVE"
            />
          </div>

          {endDriveError && (
            <div className="mt-4 p-3 rounded bg-red-950/50 border border-red-900/50 flex items-start gap-2 text-red-400 text-sm">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{endDriveError}</span>
            </div>
          )}
        </div>
      </Modal>

    </div>
  );
}

const LiveAdditionsPanel = ({ driveId, roles, rounds, panels, addLog, getHeaders, refreshState }: any) => {
  const [activeTab, setActiveTab] = useState('round');
  
  // Round state
  const [roundName, setRoundName] = useState('');
  const [roundRoleId, setRoundRoleId] = useState('');
  const [roundIsFinal, setRoundIsFinal] = useState(false);
  const [confirmRound, setConfirmRound] = useState(false);

  // Panel state
  const [panelLabel, setPanelLabel] = useState('');
  const [panelRoleId, setPanelRoleId] = useState('');
  const [panelRoundId, setPanelRoundId] = useState('');
  const [confirmPanel, setConfirmPanel] = useState(false);

  // Student state
  const [stuRollNo, setStuRollNo] = useState('');
  const [stuName, setStuName] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [stuSupersetId, setStuSupersetId] = useState('');
  const [stuRoleId, setStuRoleId] = useState('');
  const [stuRoundId, setStuRoundId] = useState('');
  const [confirmStu, setConfirmStu] = useState(false);

  const handleAddRound = async () => {
    if (!confirmRound) return setConfirmRound(true);
    if (!roundName || !roundRoleId) return addLog('Round Name and Role are required', 'error');
    const roleRounds = rounds.filter((r: any) => r.roleId === roundRoleId);
    try {
      const res = await fetch('http://localhost:3001/api/setup/rounds', {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ driveId, roleId: roundRoleId, roundNumber: roleRounds.length + 1, name: roundName, isFinal: roundIsFinal })
      });
      const data = await res.json();
      if (data.success) { addLog('Round added successfully', 'success'); refreshState(); setConfirmRound(false); setRoundName(''); }
      else addLog(data.error, 'error');
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const handleAddPanel = async () => {
    if (!confirmPanel) return setConfirmPanel(true);
    if (!panelLabel || !panelRoleId || !panelRoundId) return addLog('Label, Role and Round are required', 'error');
    try {
      const res = await fetch('http://localhost:3001/api/setup/panels', {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ driveId, roleId: panelRoleId, roundId: panelRoundId, label: panelLabel })
      });
      const data = await res.json();
      if (data.success) { addLog('Panel added successfully', 'success'); refreshState(); setConfirmPanel(false); setPanelLabel(''); }
      else addLog(data.error, 'error');
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  const handleAddStudent = async () => {
    if (!confirmStu) return setConfirmStu(true);
    if (!stuRollNo || !stuName || !stuRoleId || !stuRoundId) return addLog('RollNo, Name, Role and Round are required', 'error');
    try {
      const payload = { rollNo: stuRollNo, name: stuName, email: stuEmail || null, supersetId: stuSupersetId || null, roleId: stuRoleId, currentRoundId: stuRoundId };
      const res = await fetch('http://localhost:3001/api/setup/students/bulk', {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ driveId, students: [payload] })
      });
      const data = await res.json();
      if (data.success) { addLog('Straggler Student added successfully', 'success'); refreshState(); setConfirmStu(false); setStuRollNo(''); setStuName(''); setStuEmail(''); setStuSupersetId(''); }
      else addLog(data.error, 'error');
    } catch (e: any) { addLog(e.message, 'error'); }
  };

  return (
    <div className="space-y-6">
      <header className="mb-6">
        <h2 className="text-3xl font-medium tracking-tight text-white drop-shadow-sm">Live Additions</h2>
        <p className="text-amber-400 text-xs font-mono tracking-widest uppercase mt-1">Warning: Additive modifications to an active drive</p>
      </header>
      <div className="flex gap-4 mb-4">
        <button onClick={() => setActiveTab('round')} className={`px-4 py-2 rounded ${activeTab === 'round' ? 'bg-[#06B6D4] text-black' : 'bg-white/5 text-zinc-400'}`}>Add Round</button>
        <button onClick={() => setActiveTab('panel')} className={`px-4 py-2 rounded ${activeTab === 'panel' ? 'bg-[#06B6D4] text-black' : 'bg-white/5 text-zinc-400'}`}>Add Panel</button>
        <button onClick={() => setActiveTab('student')} className={`px-4 py-2 rounded ${activeTab === 'student' ? 'bg-[#06B6D4] text-black' : 'bg-white/5 text-zinc-400'}`}>Add Straggler Student</button>
      </div>

      <div className="bg-black/40 p-6 rounded-lg border border-white/10">
        {activeTab === 'round' && (
          <div className="space-y-4">
            <input placeholder="Round Name" value={roundName} onChange={e => setRoundName(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]" />
            <select value={roundRoleId} onChange={e => setRoundRoleId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]">
              <option value="">Select Role...</option>
              {roles.map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <label className="flex items-center gap-2 text-white"><input type="checkbox" checked={roundIsFinal} onChange={e => setRoundIsFinal(e.target.checked)} /> Is Final Round?</label>
            <button onClick={handleAddRound} className={`px-4 py-2 rounded font-bold transition-colors ${confirmRound ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'bg-[#06B6D4]/10 text-[#06B6D4] border border-[#06B6D4]/30 hover:bg-[#06B6D4]/20'}`}>
              {confirmRound ? 'Click again to confirm' : 'Add Round'}
            </button>
          </div>
        )}
        {activeTab === 'panel' && (
          <div className="space-y-4">
            <input placeholder="Panel Label (e.g. Tech-1)" value={panelLabel} onChange={e => setPanelLabel(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]" />
            <select value={panelRoleId} onChange={e => setPanelRoleId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]">
              <option value="">Select Role...</option>
              {roles.map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select value={panelRoundId} onChange={e => setPanelRoundId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]">
              <option value="">Select Round...</option>
              {rounds.filter((r: any) => !panelRoleId || r.roleId === panelRoleId).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <button onClick={handleAddPanel} className={`px-4 py-2 rounded font-bold transition-colors ${confirmPanel ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'bg-[#06B6D4]/10 text-[#06B6D4] border border-[#06B6D4]/30 hover:bg-[#06B6D4]/20'}`}>
              {confirmPanel ? 'Click again to confirm' : 'Add Panel'}
            </button>
          </div>
        )}
        {activeTab === 'student' && (
          <div className="space-y-4">
            <div className="flex gap-4">
               <input placeholder="Roll No" value={stuRollNo} onChange={e => setStuRollNo(e.target.value)} className="w-1/2 bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]" />
               <input placeholder="Name" value={stuName} onChange={e => setStuName(e.target.value)} className="w-1/2 bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]" />
            </div>
            <div className="flex gap-4">
               <input placeholder="Email (Optional)" value={stuEmail} onChange={e => setStuEmail(e.target.value)} className="w-1/2 bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]" />
               <input placeholder="Superset ID (Optional)" value={stuSupersetId} onChange={e => setStuSupersetId(e.target.value)} className="w-1/2 bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]" />
            </div>
            <select value={stuRoleId} onChange={e => setStuRoleId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]">
              <option value="">Select Role...</option>
              {roles.map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select value={stuRoundId} onChange={e => setStuRoundId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]">
              <option value="">Select Initial Round...</option>
              {rounds.filter((r: any) => !stuRoleId || r.roleId === stuRoleId).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <button onClick={handleAddStudent} className={`px-4 py-2 rounded font-bold transition-colors ${confirmStu ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'bg-[#06B6D4]/10 text-[#06B6D4] border border-[#06B6D4]/30 hover:bg-[#06B6D4]/20'}`}>
              {confirmStu ? 'Click again to confirm' : 'Add Student'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

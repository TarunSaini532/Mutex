'use client';

import { useState, useMemo, useCallback } from 'react';
import { useAppStore } from '@/store';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, AlertCircle, Database, Shield, LayoutGrid, Play, FileUp, Loader2, Eye } from 'lucide-react';
import { Modal } from '@/components/Modal';
import Papa from 'papaparse';
import { DriveArchitectureOverview } from './DriveOverview';
import type {
  DriveStats,
  InitialDriveData,
  InterviewerRecord,
  PanelRecord,
  RoleRecord,
  RoundRecord,
  StudentSummaryRecord,
} from './types';

export type { InitialDriveData };

const PRESET_ROUNDS = ['Technical', 'HR', 'Managerial', 'Aptitude', 'Group Discussion'];

function computeInitialStep(active?: InitialDriveData): number {
  if (!active) return 0;
  if (active.driveStatus === 'live' || active.driveStatus === 'ended') return 7;
  if ((active._count?.students ?? 0) > 0 || (active._count?.interviewers ?? 0) > 0) return 6;
  if ((active._count?.panels ?? 0) > 0) return 5;
  if ((active._count?.rounds ?? 0) > 0) return 4;
  if ((active._count?.roles ?? 0) > 0) return 3;
  return 2;
}

export default function SetupTab({ driveId: propDriveId, driveStatus: propDriveStatus, initialDriveData }: { driveId?: string; driveStatus?: string; initialDriveData?: InitialDriveData }) {
  const { auth } = useAppStore();
  const [currentStep, setCurrentStep] = useState(() => computeInitialStep(initialDriveData));
  const [driveId, setDriveId] = useState(() => initialDriveData?.id || propDriveId || '');
  const [driveName, setDriveName] = useState(() => initialDriveData?.name || '');
  const [isSavingDrive, setIsSavingDrive] = useState(false);
  const [driveStatus, setDriveStatus] = useState<string>(() => initialDriveData?.driveStatus || propDriveStatus || 'setup');
  const [viewMode, setViewMode] = useState<'wizard' | 'overview'>('wizard');
  const [driveRoles, setDriveRoles] = useState<RoleRecord[]>(() => initialDriveData?.roles || []);
  const [fullPanels, setFullPanels] = useState<PanelRecord[]>(() => initialDriveData?.panels || []);
  const [studentsList, setStudentsList] = useState<StudentSummaryRecord[]>(() => initialDriveData?.students || []);

  const [showStartNewModal, setShowStartNewModal] = useState(false);
  const [showEndDriveModal, setShowEndDriveModal] = useState(false);
  const [isEndingDrive, setIsEndingDrive] = useState(false);
  const [endDriveError, setEndDriveError] = useState('');
  const [endDriveConfirmationText, setEndDriveConfirmationText] = useState('');

  // Form States
  const [roleName, setRoleName] = useState(() => initialDriveData?.roles?.[0]?.name || 'Software Engineer');

  // Server Entities
  const [roleId, setRoleId] = useState(() => initialDriveData?.roles?.[0]?.id || '');

  // Dynamic Rounds & Panels
  const [roundsConfig, setRoundsConfig] = useState<{ name: string; isFinal: boolean; panelCount: number }[]>(() => {
    if (!initialDriveData?.rounds?.length) return [];
    return initialDriveData.rounds.map((r) => ({
      name: r.name,
      isFinal: r.isFinal,
      panelCount: initialDriveData.panels ? initialDriveData.panels.filter((p) => p.roundId === r.id).length || 1 : 1,
    }));
  });
  const [createdRounds, setCreatedRounds] = useState<RoundRecord[]>(() => initialDriveData?.rounds || []);
  const [createdPanels, setCreatedPanels] = useState<{ id: string; label: string; roundId: string }[]>(() => {
    if (!initialDriveData?.panels?.length) return [];
    return initialDriveData.panels
      .filter((p): p is PanelRecord & { roundId: string } => typeof p.roundId === 'string' && p.roundId.length > 0)
      .map((p) => ({ id: p.id, label: p.label, roundId: p.roundId }));
  });

  // Stats for sidebar
  const [stats, setStats] = useState<DriveStats>(() => initialDriveData?._count || { roles: 0, rounds: 0, panels: 0, interviewers: 0, students: 0 });
  const [logs, setLogs] = useState<{ message: string; type: 'success' | 'error' }[]>([]);

  const [intCsvText, setIntCsvText] = useState('name,company,password,eligibleRoles\nTechInt,TechCorp,password123,Software Engineer\nHRInt,HRCorp,password123,Software Engineer');
  const [stuCsvText, setStuCsvText] = useState('rollNo,name\n21BCS100,Alice\n21BCS101,Bob');
  const [createdInterviewers, setCreatedInterviewers] = useState<InterviewerRecord[]>(() => initialDriveData?.interviewers || []);
  const [assignments, setAssignments] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    initialDriveData?.panels?.forEach((p) => {
      if (p.interviewerId) initial[p.id] = p.interviewerId;
    });
    return initial;
  });
  const [managingExceptionsFor, setManagingExceptionsFor] = useState<string | null>(null);
  const [editingRoundIds, setEditingRoundIds] = useState<string[]>([]);

  const isReadOnly = driveStatus === 'live' || driveStatus === 'ended';

  const addLog = (msg: string, type: 'success' | 'error') => {
    setLogs(prev => [...prev, { message: msg, type }]);
  };

  const getHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${auth.token}`
  }), [auth.token]);

  const refreshDriveData = useCallback(async () => {
    if (!driveId || !auth.token) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
        headers: { Authorization: `Bearer ${auth.token}` }
      });
      if (!res.ok) return;
      const json = await res.json();
      const updated = (json.data as InitialDriveData[] | undefined)?.find((d) => d.id === driveId);
      if (!updated) return;
      setDriveName(updated.name || '');
      setDriveStatus(updated.driveStatus);
      setDriveRoles(updated.roles || []);
      setCreatedRounds(updated.rounds || []);
      setFullPanels(updated.panels || []);
      setCreatedPanels(
        (updated.panels || [])
          .filter((p): p is PanelRecord & { roundId: string } => typeof p.roundId === 'string' && p.roundId.length > 0)
          .map((p) => ({ id: p.id, label: p.label, roundId: p.roundId }))
      );
      setCreatedInterviewers(updated.interviewers || []);
      setStudentsList(updated.students || []);
      if (updated._count) setStats(updated._count);
    } catch {
      // Keep current local state if background refresh fails
    }
  }, [driveId, auth.token]);

  const maxRequiredInterviewers = useMemo(() => {
    let max = 0;
    roundsConfig.forEach(r => {
      if (r.panelCount > max) max = r.panelCount;
    });
    return max;
  }, [roundsConfig]);

  const maxAllowedStep = useMemo(() => {
    if (driveStatus === 'live' || driveStatus === 'ended') return 7;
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
    setDriveName('');
    setDriveStatus('setup');
    setViewMode('wizard');
    setDriveRoles([]);
    setRoleId('');
    setRoundsConfig([]);
    setCreatedRounds([]);
    setCreatedPanels([]);
    setFullPanels([]);
    setCreatedInterviewers([]);
    setStudentsList([]);
    setAssignments({});
    setStats({ roles: 0, rounds: 0, panels: 0, interviewers: 0, students: 0 });
    setCurrentStep(1);
    setShowStartNewModal(false);
  };

  // Steps Logic
  const createDrive = async () => {
    if (driveId || isSavingDrive) return;
    setIsSavingDrive(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          name: driveName.trim() || undefined,
          date: new Date().toISOString()
        })
      });
      const data = await res.json();
      if (data.success) {
        setDriveId(data.data.id);
        setDriveName(data.data.name || '');
        addLog(`Drive Created successfully${data.data.name ? `: ${data.data.name}` : ''}`, 'success');
        advance(2);
      } else {
        addLog(data.error, 'error');
      }
    } catch (e: unknown) {
      addLog(e instanceof Error ? e.message : 'Request failed', 'error');
    } finally {
      setIsSavingDrive(false);
    }
  };

  const saveDriveDetails = async (shouldAdvance = true) => {
    if (!driveId || isSavingDrive) return;
    setIsSavingDrive(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({ name: driveName.trim() })
      });
      const data = await res.json();
      if (data.success) {
        setDriveName(data.data.name || '');
        addLog(`Drive name saved: ${data.data.name || 'Untitled Drive'}`, 'success');
        if (shouldAdvance && currentStep === 1) {
          setCurrentStep(2);
        }
      } else {
        addLog(data.error, 'error');
      }
    } catch (e: unknown) {
      addLog(e instanceof Error ? e.message : 'Request failed', 'error');
    } finally {
      setIsSavingDrive(false);
    }
  };

  const createRole = async () => {
    const isUpdate = stats.roles > 0 && roleId;
    if (isUpdate && !window.confirm('You are updating an existing role. Proceed?')) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/roles${isUpdate ? `/${roleId}` : ''}`, {
        method: isUpdate ? 'PUT' : 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ driveId, name: roleName })
      });
      const data = await res.json();
      if (data.success) {
        setRoleId(data.data.id);
        setDriveRoles((prev) => {
          const idx = prev.findIndex((r) => r.id === data.data.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = data.data;
            return next;
          }
          return [...prev, data.data];
        });
        if (!isUpdate) setStats(s => ({ ...s, roles: 1 }));
        setIntCsvText(prev =>
          prev === 'name,company,password,eligibleRoles\nTechInt,TechCorp,password123,Software Engineer\nHRInt,HRCorp,password123,Software Engineer'
            ? `name,company,password,eligibleRoles\nTechInt,TechCorp,password123,${data.data.name}\nHRInt,HRCorp,password123,${data.data.name}`
            : prev
        );
        addLog(`Role ${isUpdate ? 'Updated' : 'Created'}: ${data.data.name}`, 'success');
        setCurrentStep(3);
      } else addLog(data.error, 'error');
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const createRounds = async () => {
    const isUpdate = stats.rounds > 0;
    if (isUpdate && !window.confirm('Warning: You are rewriting rounds. Existing panels may be orphaned. Proceed?')) return;

    if (roundsConfig.length === 0) {
      return addLog('You must create at least one round.', 'error');
    }

    const updatedRoundsConfig = roundsConfig.map((r, i) => ({
      ...r,
      isFinal: i === roundsConfig.length - 1
    }));

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}/rounds`, {
        method: 'PUT', headers: getHeaders(),
        body: JSON.stringify({ roleId, rounds: updatedRoundsConfig })
      });
      const data = await res.json();
      if (!data.success) return addLog(data.error, 'error');

      setCreatedRounds(data.data);
      setStats(s => ({ ...s, rounds: data.data.length }));
      addLog(`${isUpdate ? 'Updated' : 'Provisioned'} ${data.data.length} Rounds`, 'success');
      setCurrentStep(4);
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const createPanels = async () => {
    const isUpdate = stats.panels > 0;
    if (isUpdate && !window.confirm('Warning: You are rewriting panels. Data mappings might be lost. Proceed?')) return;
    try {
      const generatedPanels = [];
      for (let i = 0; i < roundsConfig.length; i++) {
        const roundId = createdRounds.find((r) => r.name === roundsConfig[i].name)?.id;
        const count = roundsConfig[i].panelCount || 1;

        if (!roundId) {
          console.warn(`Round ${roundsConfig[i].name} has no backend ID. Skipping panel generation.`);
          continue;
        }

        for (let j = 0; j < count; j++) {
          generatedPanels.push({ label: `${roundsConfig[i].name} - Panel ${j + 1}`, roundId });
        }
      }

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}/panels`, {
        method: 'PUT', headers: getHeaders(),
        body: JSON.stringify({ roleId, panels: generatedPanels })
      });
      const data = await res.json();
      if (!data.success) return addLog(data.error, 'error');

      const validCreated = (data.data as PanelRecord[])
        .filter((p): p is PanelRecord & { roundId: string } => typeof p.roundId === 'string' && p.roundId.length > 0)
        .map((p) => ({ id: p.id, label: p.label, roundId: p.roundId }));
      setCreatedPanels(validCreated);
      setFullPanels(data.data as PanelRecord[]);
      setStats(s => ({ ...s, panels: data.data.length }));
      addLog(`${isUpdate ? 'Updated' : 'Provisioned'} Panels successfully`, 'success');
      setCurrentStep(5);
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const saveExceptions = async () => {
    if (!managingExceptionsFor) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}/interviewers/${managingExceptionsFor}/eligibility`, {
        method: 'PUT', headers: getHeaders(),
        body: JSON.stringify({ roleId, roundIds: editingRoundIds })
      });
      const data = await res.json();
      if (data.success) {
        addLog('Successfully updated interviewer exceptions', 'success');
        setCreatedInterviewers(prev => prev.map(inv => {
          if (inv.id !== managingExceptionsFor) return inv;
          const newEligibilities = inv.eligibilities?.filter((e) => e.roleId !== roleId) || [];
          if (editingRoundIds.length === 0) {
            newEligibilities.push({ roleId, roundId: null });
          } else {
            editingRoundIds.forEach(rId => newEligibilities.push({ roleId, roundId: rId }));
          }
          return { ...inv, eligibilities: newEligibilities };
        }));
        setManagingExceptionsFor(null);
      } else {
        addLog(data.error, 'error');
      }
    } catch (e: unknown) {
      addLog(e instanceof Error ? e.message : 'Request failed', 'error');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, setter: (val: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv')) {
      return addLog('Please select a valid .csv file.', 'error');
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text || text.trim() === '') {
        return addLog('The selected CSV file is empty or unreadable.', 'error');
      }
      setter(text);
      addLog(`Loaded ${file.name}`, 'success');
    };
    reader.onerror = () => {
      addLog('Error reading file.', 'error');
    };
    reader.readAsText(file);

    e.target.value = '';
  };

  const importData = async () => {
    if ((stats.students > 0 || stats.interviewers > 0) && !window.confirm('Warning: Data has already been imported. Proceeding will append this data to the existing setup. Proceed?')) {
      return;
    }
    try {
      // Parse Interviewers
      const intParsed = Papa.parse<Record<string, string>>(intCsvText, { header: true, skipEmptyLines: true }).data;
      const interviewersToImport = intParsed.map((i) => ({
        driveId,
        name: i.name,
        company: i.company,
        password: i.password,
        eligibleRoles: i.eligibleRoles,
      }));

      const resInt = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/interviewers/bulk`, {
        method: 'POST', headers: getHeaders(), body: JSON.stringify({ driveId, interviewers: interviewersToImport })
      });
      const dataInt = await resInt.json();
      if (dataInt.success) {
        setCreatedInterviewers(dataInt.data);
        setStats(s => ({ ...s, interviewers: dataInt.data.length }));
        addLog(`Imported ${dataInt.data.length} interviewers`, 'success');
      } else return addLog(dataInt.error, 'error');

      // Parse Students
      const stuParsed = Papa.parse<Record<string, string>>(stuCsvText, { header: true, skipEmptyLines: true }).data;
      const studentsToImport = stuParsed.map((s) => {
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

      const resStu = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/students/bulk`, {
        method: 'POST', headers: getHeaders(), body: JSON.stringify({ driveId, students: studentsToImport })
      });
      const dataStu = await resStu.json();
      if (dataStu.success) {
        setStats(s => ({ ...s, students: dataStu.data.length }));
        addLog(`Imported ${dataStu.data.length} students`, 'success');
        void refreshDriveData();
        setCurrentStep(6);
      } else return addLog(dataStu.error, 'error');

    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const saveAssignments = async () => {
    try {
      const payload = Object.entries(assignments).map(([panelId, interviewerId]) => ({
        panelId, interviewerId
      }));
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}/panels/assignments`, {
        method: 'PUT', headers: getHeaders(), body: JSON.stringify({ assignments: payload })
      });
      const data = await res.json();
      if (data.success) {
        addLog('Saved interviewer assignments', 'success');
        void refreshDriveData();
        advance(7);
      } else addLog(data.error, 'error');
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const startDrive = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}/status`, {
        method: 'PUT', headers: getHeaders(), body: JSON.stringify({ driveStatus: 'live' })
      });
      const data = await res.json();
      if (data.success) {
        addLog(`Drive is now LIVE`, 'success');
        setDriveStatus('live');
        void refreshDriveData();
      } else addLog(data.error, 'error');
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const confirmEndDrive = async () => {
    if (endDriveConfirmationText !== 'END DRIVE') return;
    setIsEndingDrive(true);
    setEndDriveError('');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}/status`, {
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
        void refreshDriveData();
      } else {
        setEndDriveError(data.error || 'Failed to end drive.');
        addLog(data.error, 'error');
      }
    } catch (e: unknown) {
      clearTimeout(timeoutId);
      if (e instanceof Error && e.name === 'AbortError') {
        setEndDriveError('Request timed out after 15 seconds.');
        addLog('Request timed out', 'error');
      } else {
        const msg = e instanceof Error ? e.message : 'Network error occurred.';
        setEndDriveError(msg);
        addLog(msg, 'error');
      }
    } finally {
      setIsEndingDrive(false);
    }
  };

  const effectiveRoles = driveRoles.length > 0 ? driveRoles : (roleId ? [{ id: roleId, name: roleName }] : []);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {driveStatus === 'live' ? (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-black/50 border border-white/10 rounded-lg p-5">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#06B6D4]">Live Drive Console</span>
              <h2 className="text-2xl font-medium text-white mt-0.5">{driveName || 'Untitled Drive'}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={driveName}
                onChange={(e) => setDriveName(e.target.value)}
                data-testid="input-drive-name-live"
                placeholder="Company / Drive Name"
                className="input-field py-2 px-3 text-sm w-60"
              />
              <button
                type="button"
                disabled={isSavingDrive}
                onClick={() => saveDriveDetails(false)}
                className="btn-primary py-2 px-3 text-xs font-mono uppercase tracking-wider"
              >
                {isSavingDrive ? 'Saving...' : 'Save Name'}
              </button>
              <button
                type="button"
                onClick={() => setShowEndDriveModal(true)}
                data-testid="btn-end-drive"
                className="bg-red-950 hover:bg-red-900 border border-red-900 text-red-400 font-mono text-xs font-bold uppercase tracking-wider px-4 py-2 rounded transition-colors"
              >
                END DRIVE
              </button>
            </div>
          </div>

          <DriveArchitectureOverview
            driveName={driveName}
            driveStatus={driveStatus}
            date={initialDriveData?.date}
            roles={effectiveRoles}
            rounds={createdRounds}
            panels={fullPanels}
            interviewers={createdInterviewers}
            students={studentsList}
            stats={stats}
          />

          <LiveAdditionsPanel
            driveId={driveId}
            roles={effectiveRoles}
            rounds={createdRounds}
            addLog={addLog}
            getHeaders={getHeaders}
            refreshState={() => void refreshDriveData()}
          />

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
      ) : (
        <div className="flex gap-8">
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
                { step: 6, label: 'Assignments' },
                { step: 7, label: 'Launch' },
              ].map(s => (
                <div
                  key={s.step}
                  onClick={() => {
                    setViewMode('wizard');
                    handleStepClick(s.step);
                  }}
                  className={`px-4 py-3 rounded flex items-center gap-3 transition-colors ${stepIsClickable(s.step) ? 'cursor-pointer hover:bg-white/5' : ''} ${viewMode === 'wizard' && currentStep === s.step ? 'bg-[#06B6D4]/10 text-[#06B6D4] border border-[#06B6D4]/30' : currentStep > s.step ? 'text-emerald-400' : 'text-zinc-600'}`}
                >
                  {currentStep > s.step ? <CheckCircle size={16} /> : <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center text-[10px] ${viewMode === 'wizard' && currentStep === s.step ? 'border-[#06B6D4]' : 'border-zinc-700'}`}>{s.step}</div>}
                  <span className="font-medium text-sm">{s.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Main Content Area */}
          <div className="flex-1 space-y-6">
            <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-medium tracking-tight text-white drop-shadow-sm">System Setup</h2>
                <p className="text-[#06B6D4] text-xs font-mono tracking-widest uppercase mt-1">
                  {driveName ? `${driveName} — Guided Drive Configuration` : 'Guided Drive Configuration'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {driveId && (
                  <div className="flex items-center border border-white/10 rounded overflow-hidden bg-black/40" role="group" aria-label="Setup view mode">
                    <button
                      type="button"
                      aria-pressed={viewMode === 'wizard'}
                      onClick={() => setViewMode('wizard')}
                      className={`px-3 py-2 text-xs font-mono uppercase tracking-wider border-b-2 transition-colors ${
                        viewMode === 'wizard'
                          ? 'text-[#06B6D4] border-[#06B6D4] bg-[#06B6D4]/10'
                          : 'text-zinc-400 border-transparent hover:text-white'
                      }`}
                    >
                      Setup Wizard
                    </button>
                    <button
                      type="button"
                      data-testid="btn-toggle-overview"
                      aria-pressed={viewMode === 'overview'}
                      onClick={() => setViewMode('overview')}
                      className={`px-3 py-2 text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 border-b-2 transition-colors ${
                        viewMode === 'overview'
                          ? 'text-[#06B6D4] border-[#06B6D4] bg-[#06B6D4]/10'
                          : 'text-zinc-400 border-transparent hover:text-white'
                      }`}
                    >
                      <Eye size={13} /> Visual Overview
                    </button>
                  </div>
                )}
                {driveId && driveStatus !== 'ended' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={driveName}
                      onChange={(e) => setDriveName(e.target.value)}
                      data-testid="input-drive-name-header"
                      placeholder="Company / Drive Name"
                      className="input-field py-2 px-3 text-sm w-56"
                    />
                    <button
                      type="button"
                      disabled={isSavingDrive}
                      onClick={() => saveDriveDetails(false)}
                      data-testid="btn-save-drive-header"
                      className="btn-primary py-2 px-3 text-xs font-mono uppercase tracking-wider"
                    >
                      {isSavingDrive ? 'Saving...' : 'Save Name'}
                    </button>
                  </div>
                )}
              </div>
            </header>

            {viewMode === 'overview' ? (
              <DriveArchitectureOverview
                driveName={driveName}
                driveStatus={driveStatus}
                date={initialDriveData?.date}
                roles={effectiveRoles}
                rounds={createdRounds}
                panels={fullPanels}
                interviewers={createdInterviewers}
                students={studentsList}
                stats={stats}
              />
            ) : (
              <div className="bg-black/40 backdrop-blur-xl border border-white/5 rounded-lg p-6 shadow-xl relative min-h-[400px]">
                <AnimatePresence mode="wait">

            {/* Step 1 */}
            {currentStep === 1 && (
              <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                <h3 className="text-xl text-white font-medium mb-4 flex items-center gap-2"><Database className="text-[#06B6D4]" /> Initialize Drive</h3>
                <p className="text-zinc-400 text-sm mb-4">
                  {driveId
                    ? 'Set or update the company / drive name for this placement drive instance.'
                    : 'Create a new isolated drive environment for this placement session.'}
                </p>
                <div className="max-w-md space-y-2">
                  <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500">Company / Drive Name</label>
                  <input
                    disabled={isReadOnly}
                    data-testid="input-drive-name"
                    type="text"
                    value={driveName}
                    onChange={e => setDriveName(e.target.value)}
                    className="input-field w-full disabled:opacity-50"
                    placeholder="e.g. Google Campus Drive"
                  />
                </div>
                <div className="pt-2 flex items-center gap-4">
                  {!isReadOnly && !driveId && (
                    <button disabled={isSavingDrive} data-testid="btn-create-drive" onClick={createDrive} className="btn-primary">
                      {isSavingDrive ? 'Creating...' : 'Create New Drive Instance'}
                    </button>
                  )}
                  {!isReadOnly && driveId && (
                    <>
                      <button disabled={isSavingDrive} data-testid="btn-save-drive" onClick={() => saveDriveDetails(true)} className="btn-primary">
                        {isSavingDrive ? 'Saving...' : 'Save Drive Name'}
                      </button>
                      <button onClick={() => setCurrentStep(2)} className="text-[#06B6D4] text-xs font-mono tracking-widest uppercase hover:underline">
                        Proceed to Next Step &rarr;
                      </button>
                    </>
                  )}
                </div>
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
                <p className="text-zinc-400 text-sm mb-6">Configure the rounds for this drive. The last round is automatically the final round.</p>

                {!isReadOnly && (
                  <div className="flex gap-2 flex-wrap mb-6">
                    <span className="text-xs text-zinc-500 flex items-center mr-2">Presets:</span>
                    {PRESET_ROUNDS.map(preset => (
                      <button
                        key={preset}
                        onClick={() => {
                          let finalName = preset;
                          let counter = 2;
                          while (roundsConfig.some(r => r.name === finalName)) {
                            finalName = `${preset} ${counter}`;
                            counter++;
                          }
                          setRoundsConfig([...roundsConfig, { name: finalName, isFinal: false, panelCount: 1 }]);
                        }}
                        className="text-[10px] uppercase font-mono tracking-wider bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-3 py-1.5 rounded border border-zinc-700 transition-colors"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-3 max-w-lg">
                  {roundsConfig.map((rc, i) => (
                    <div key={i} className="flex gap-4 items-center">
                      <input disabled={isReadOnly} type="text" value={rc.name} onChange={e => { const newR = [...roundsConfig]; newR[i].name = e.target.value; setRoundsConfig(newR); }} className="input-field flex-1 disabled:opacity-50" placeholder="Round Name" />
                      {i === roundsConfig.length - 1 && <span className="text-[10px] uppercase font-mono text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded shrink-0">Final Round</span>}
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
                      <label className="text-xs text-zinc-500 font-mono">Round {i + 1}: {r.name} (Panels count)</label>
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
                    <label className="text-xs text-zinc-400 uppercase tracking-widest font-mono block mb-1">Interviewers CSV (name,company,password,eligibleRoles)</label>
                    <p className="text-[10px] text-zinc-500 mb-2 font-mono leading-tight">
                      eligibleRoles = job role(s) this interviewer can evaluate (e.g. &apos;Software Engineer&apos;), not round names. All rounds under a role are included by default — restrict specific rounds afterward in Step 6&apos;s Exception Overrides.
                    </p>
                    <input type="file" accept=".csv" disabled={isReadOnly} className="block w-full text-xs text-zinc-400 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-zinc-800 file:text-[#06B6D4] hover:file:bg-zinc-700 transition-colors mb-2" onChange={(e) => handleFileUpload(e, setIntCsvText)} />
                    <textarea disabled={isReadOnly} data-testid="input-interviewers" value={intCsvText} onChange={e => setIntCsvText(e.target.value)} className="input-field w-full h-48 font-mono text-xs whitespace-pre disabled:opacity-50" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-zinc-400 uppercase tracking-widest font-mono block mb-1">Students CSV (rollNo,name)</label>
                    <input type="file" accept=".csv" disabled={isReadOnly} className="block w-full text-xs text-zinc-400 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-zinc-800 file:text-[#06B6D4] hover:file:bg-zinc-700 transition-colors mb-2" onChange={(e) => handleFileUpload(e, setStuCsvText)} />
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

                <div className="bg-zinc-900/80 border border-zinc-800 p-4 rounded-lg mb-6">
                  <p className="text-sm text-zinc-300">
                    <span className="text-emerald-400 font-bold">Requirement:</span> This drive requires at least <strong className="text-white">{maxRequiredInterviewers} distinct interviewers</strong> (based on your largest round).
                  </p>
                  {createdInterviewers.length < maxRequiredInterviewers && (
                    <div className="mt-3 p-3 bg-red-500/10 border border-red-500/20 rounded flex items-start gap-3">
                      <AlertCircle className="text-red-400 shrink-0" size={18} />
                      <p className="text-xs text-red-400 leading-relaxed">
                        You have only imported {createdInterviewers.length} interviewers. Please go back to Step 5 and import more interviewers before continuing.
                      </p>
                    </div>
                  )}
                </div>

                {createdInterviewers.length >= maxRequiredInterviewers && (
                  <>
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
                                      {createdInterviewers.map(inv => {
                                        // Check if this interviewer is already assigned to ANOTHER panel in the SAME round
                                        const isAssignedToOtherPanelInRound = roundPanels.some(rp => rp.id !== panel.id && assignments[rp.id] === inv.id);

                                        // Check eligibility for this role and round
                                        const isEligible = inv.eligibilities?.some((e) =>
                                          e.roleId === roleId && (e.roundId === null || e.roundId === round.id)
                                        ) ?? true; // fallback to true if no eligibilities array (legacy data)

                                        const isDisabled = isAssignedToOtherPanelInRound || !isEligible;
                                        let reason = '';
                                        if (!isEligible) reason = '(Not eligible for this round)';
                                        else if (isAssignedToOtherPanelInRound) reason = '(Already assigned in this round)';

                                        return (
                                          <option key={inv.id} value={inv.id} disabled={isDisabled}>
                                            {inv.name} ({inv.company}) {reason}
                                          </option>
                                        );
                                      })}
                                    </select>
                                    {rIndex > 0 && (() => {
                                      // Find previous round's equivalent panel by index
                                      const prevRound = createdRounds[rIndex - 1];
                                      const prevRoundPanels = createdPanels.filter(p => p.roundId === prevRound.id);
                                      const prevPanel = prevRoundPanels[pIndex];

                                      let prevInterviewerId = '';
                                      let isPrevInterviewerEligible = false;

                                      if (prevPanel && assignments[prevPanel.id]) {
                                        prevInterviewerId = assignments[prevPanel.id];
                                        const prevInv = createdInterviewers.find(i => i.id === prevInterviewerId);
                                        isPrevInterviewerEligible = prevInv?.eligibilities?.some((e) =>
                                          e.roleId === roleId && (e.roundId === null || e.roundId === round.id)
                                        ) ?? true;
                                      }

                                      if (prevPanel && prevInterviewerId) {
                                        return (
                                          <button
                                            disabled={!isPrevInterviewerEligible}
                                            onClick={() => {
                                              if (isPrevInterviewerEligible) {
                                                setAssignments({ ...assignments, [panel.id]: prevInterviewerId });
                                              }
                                            }}
                                            className={`text-xs text-left ${isPrevInterviewerEligible ? 'text-[#06B6D4] hover:underline' : 'text-zinc-600 cursor-not-allowed'} flex items-center justify-between`}
                                            title={!isPrevInterviewerEligible ? 'Interviewer is not eligible for this round' : ''}
                                          >
                                            <span>Same as Round {rIndex}, Panel {pIndex + 1}</span>
                                            {!isPrevInterviewerEligible && <span className="text-[10px] uppercase text-zinc-600">(Not eligible)</span>}
                                          </button>
                                        );
                                      }
                                      return null;
                                    })()}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-8 bg-zinc-900/50 border border-zinc-800 p-4 rounded-lg">
                      <h4 className="text-sm font-medium text-white mb-4">Interviewer Round Exceptions (Optional)</h4>
                      <p className="text-xs text-zinc-400 mb-4">Restrict specific interviewers to only appear in certain rounds.</p>

                      <div className="space-y-4">
                        {createdInterviewers.map(inv => {
                          const isManaging = managingExceptionsFor === inv.id;
                          return (
                            <div key={inv.id} className="bg-black/40 border border-white/5 p-3 rounded flex items-center justify-between">
                              <div>
                                <span className="text-sm text-zinc-300">{inv.name} ({inv.company})</span>
                                {inv.eligibilities && (
                                  <div className="text-[10px] text-zinc-500 font-mono mt-1">
                                    Eligible Rounds: {
                                      inv.eligibilities.some((e) => e.roleId === roleId && e.roundId === null)
                                        ? 'All Rounds'
                                        : inv.eligibilities.filter((e) => e.roleId === roleId).map((e) => createdRounds.find(r => r.id === e.roundId)?.name).join(', ') || 'None'
                                    }
                                  </div>
                                )}
                              </div>

                              {!isManaging ? (
                                <button
                                  onClick={() => {
                                    setManagingExceptionsFor(inv.id);
                                    const roleEligs = inv.eligibilities?.filter((e) => e.roleId === roleId) || [];
                                    if (roleEligs.some((e) => e.roundId === null) || roleEligs.length === 0) {
                                      setEditingRoundIds([]);
                                    } else {
                                      setEditingRoundIds(roleEligs.map((e) => e.roundId).filter((id): id is string => id !== null));
                                    }
                                  }}
                                  className="text-xs text-[#06B6D4] hover:underline"
                                >
                                  Edit Restrictions
                                </button>
                              ) : (
                                <div className="flex flex-col items-end gap-3">
                                  <div className="flex gap-4">
                                    {createdRounds.map(r => (
                                      <label key={r.id} className="flex items-center gap-2 text-xs text-zinc-300">
                                        <input
                                          type="checkbox"
                                          checked={editingRoundIds.length === 0 || editingRoundIds.includes(r.id)}
                                          onChange={e => {
                                            if (e.target.checked) {
                                              if (editingRoundIds.length === 0) {
                                                // From all to specific
                                                setEditingRoundIds(createdRounds.map(cr => cr.id).filter(id => id !== r.id ? true : false));
                                              } else {
                                                const newRounds = [...editingRoundIds, r.id];
                                                if (newRounds.length === createdRounds.length) setEditingRoundIds([]); // all rounds
                                                else setEditingRoundIds(newRounds);
                                              }
                                            } else {
                                              if (editingRoundIds.length === 0) {
                                                // From all to specific (minus this one)
                                                setEditingRoundIds(createdRounds.map(cr => cr.id).filter(id => id !== r.id));
                                              } else {
                                                setEditingRoundIds(editingRoundIds.filter(id => id !== r.id));
                                              }
                                            }
                                          }}
                                        />
                                        {r.name}
                                      </label>
                                    ))}
                                  </div>
                                  <div className="flex gap-2">
                                    <button onClick={() => setManagingExceptionsFor(null)} className="text-xs text-zinc-400 hover:text-white px-2 py-1">Cancel</button>
                                    <button onClick={saveExceptions} className="text-xs bg-[#06B6D4]/20 text-[#06B6D4] hover:bg-[#06B6D4]/30 px-3 py-1 rounded">Save</button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {!isReadOnly && <button data-testid="btn-save-assignments" onClick={saveAssignments} className="btn-primary w-full justify-center mt-4">Save Assignments</button>}
                  </>
                )}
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

                {driveStatus === 'ended' && (
                  <div className="text-left pt-6 border-t border-white/10">
                    <DriveArchitectureOverview
                      driveName={driveName}
                      driveStatus={driveStatus}
                      date={initialDriveData?.date}
                      roles={effectiveRoles}
                      rounds={createdRounds}
                      panels={fullPanels}
                      interviewers={createdInterviewers}
                      students={studentsList}
                      stats={stats}
                    />
                  </div>
                )}
              </motion.div>
            )}

          </AnimatePresence>
        </div>
        )}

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
        </div>
      )}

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
              Type &quot;END DRIVE&quot; to confirm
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

interface LiveAdditionsProps {
  driveId: string;
  roles: RoleRecord[];
  rounds: { id: string; name: string; roleId?: string }[];
  addLog: (msg: string, type: 'success' | 'error') => void;
  getHeaders: () => Record<string, string>;
  refreshState: () => void;
}

const LiveAdditionsPanel = ({ driveId, roles, rounds, addLog, getHeaders, refreshState }: LiveAdditionsProps) => {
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
    const roleRounds = rounds.filter((r) => r.roleId === roundRoleId);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/rounds`, {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ driveId, roleId: roundRoleId, roundNumber: roleRounds.length + 1, name: roundName, isFinal: roundIsFinal })
      });
      const data = await res.json();
      if (data.success) { addLog('Round added successfully', 'success'); refreshState(); setConfirmRound(false); setRoundName(''); }
      else addLog(data.error, 'error');
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const handleAddPanel = async () => {
    if (!confirmPanel) return setConfirmPanel(true);
    if (!panelLabel || !panelRoleId || !panelRoundId) return addLog('Label, Role and Round are required', 'error');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/panels`, {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ driveId, roleId: panelRoleId, roundId: panelRoundId, label: panelLabel })
      });
      const data = await res.json();
      if (data.success) { addLog('Panel added successfully', 'success'); refreshState(); setConfirmPanel(false); setPanelLabel(''); }
      else addLog(data.error, 'error');
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  const handleAddStudent = async () => {
    if (!confirmStu) return setConfirmStu(true);
    if (!stuRollNo || !stuName || !stuRoleId || !stuRoundId) return addLog('RollNo, Name, Role and Round are required', 'error');
    try {
      const payload = { rollNo: stuRollNo, name: stuName, email: stuEmail || null, supersetId: stuSupersetId || null, roleId: stuRoleId, currentRoundId: stuRoundId };
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/students/bulk`, {
        method: 'POST', headers: getHeaders(),
        body: JSON.stringify({ driveId, students: [payload] })
      });
      const data = await res.json();
      if (data.success) { addLog('Straggler Student added successfully', 'success'); refreshState(); setConfirmStu(false); setStuRollNo(''); setStuName(''); setStuEmail(''); setStuSupersetId(''); }
      else addLog(data.error, 'error');
    } catch (e: unknown) { addLog(e instanceof Error ? e.message : 'Request failed', 'error'); }
  };

  return (
    <div className="space-y-6 bg-black/40 border border-white/10 rounded-lg p-6">
      <header className="mb-4">
        <h2 className="text-2xl font-medium tracking-tight text-white drop-shadow-sm">Live Additions</h2>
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
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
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
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select value={panelRoundId} onChange={e => setPanelRoundId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]">
              <option value="">Select Round...</option>
              {rounds.filter((r) => !panelRoleId || r.roleId === panelRoleId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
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
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select value={stuRoundId} onChange={e => setStuRoundId(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-[#06B6D4]">
              <option value="">Select Initial Round...</option>
              {rounds.filter((r) => !stuRoleId || r.roleId === stuRoleId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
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

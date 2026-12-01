'use client';

import { Users, Layers, LayoutGrid, UserCheck, GraduationCap, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import {
  DriveStats,
  InterviewerRecord,
  PanelRecord,
  RoleRecord,
  RoundRecord,
  StudentSummaryRecord,
} from './types';

interface DriveOverviewProps {
  driveName: string;
  driveStatus: string;
  date?: string;
  roles: RoleRecord[];
  rounds: RoundRecord[];
  panels: PanelRecord[];
  interviewers: InterviewerRecord[];
  students: StudentSummaryRecord[];
  stats: DriveStats;
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'shortlisted':
      return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
    case 'rejected':
    case 'absent':
      return 'bg-red-500/10 text-red-400 border-red-500/30';
    case 'in_progress':
      return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30';
    case 'on_hold':
      return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
    default:
      return 'bg-zinc-800/80 text-zinc-300 border-zinc-700';
  }
}

export function DriveArchitectureOverview({
  driveName,
  driveStatus,
  date,
  roles,
  rounds,
  panels,
  interviewers,
  students,
  stats,
}: DriveOverviewProps) {
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  const roundMap = new Map(rounds.map((r) => [r.id, r]));
  const interviewerMap = new Map(interviewers.map((i) => [i.id, i]));
  const panelMap = new Map(panels.map((p) => [p.id, p]));
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const summaryMetrics = [
    { label: 'Roles', value: stats.roles || roles.length, icon: Layers },
    { label: 'Rounds', value: stats.rounds || rounds.length, icon: Clock },
    { label: 'Generated Panels', value: stats.panels || panels.length, icon: LayoutGrid },
    { label: 'Interviewers', value: stats.interviewers || interviewers.length, icon: UserCheck },
    { label: 'Candidates', value: stats.students || students.length, icon: GraduationCap },
  ];

  // Include unassigned/orphaned panels if any exist outside role grouping
  const assignedRoleIds = new Set(roles.map((r) => r.id));
  const orphanPanels = panels.filter((p) => !p.roleId || !assignedRoleIds.has(p.roleId));

  return (
    <section className="space-y-6" data-testid="drive-architecture-overview">
      <div className="bg-black/40 backdrop-blur-xl border border-white/10 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-xl font-medium text-white tracking-tight">
              {driveName || 'Untitled Drive'} — Drive Setup Overview
            </h3>
            <p className="text-xs font-mono text-zinc-400 mt-1">
              {date ? `Scheduled ${new Date(date).toLocaleDateString()} · ` : ''}
              Visual breakdown of roles, rounds, generated panels, interviewer mappings, and candidates
            </p>
          </div>
          <span
            className={`px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider border rounded ${
              driveStatus === 'live'
                ? 'bg-[#06B6D4]/10 text-[#06B6D4] border-[#06B6D4]/40'
                : driveStatus === 'ended'
                  ? 'bg-zinc-800 text-zinc-300 border-zinc-700'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
            }`}
          >
            {driveStatus}
          </span>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {summaryMetrics.map(({ label, value, icon: Icon }) => (
            <div key={label} className="bg-zinc-950/70 border border-white/5 rounded-md p-3.5">
              <div className="flex items-center justify-between text-zinc-500 text-[11px] font-mono uppercase tracking-wider">
                <span>{label}</span>
                <Icon size={14} className="text-[#06B6D4]" />
              </div>
              <div className="text-2xl font-mono font-semibold text-white mt-1.5">{value}</div>
            </div>
          ))}
        </div>

        {/* Pipeline Visualization: Roles -> Rounds -> Generated Panels */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-mono uppercase tracking-widest text-zinc-400">
              Pipeline & Generated Panels
            </h4>
            <span className="text-xs font-mono text-zinc-500">
              {panels.filter((p) => p.interviewerId || p.interviewer).length}/{panels.length} panels assigned
            </span>
          </div>

          {roles.length === 0 ? (
            <div className="p-6 border border-dashed border-zinc-800 rounded text-center text-sm text-zinc-500 font-mono">
              No roles provisioned for this drive yet.
            </div>
          ) : (
            roles.map((role) => {
              const roleRounds = rounds
                .filter((r) => !r.roleId || r.roleId === role.id)
                .sort((a, b) => a.roundNumber - b.roundNumber);
              const roleStudents = students.filter((s) => s.roleId === role.id);
              const rolePanels = panels.filter((p) => !p.roleId || p.roleId === role.id);

              return (
                <div key={role.id} className="bg-zinc-950/60 border border-white/10 rounded-lg p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-2 h-2 rounded-full bg-[#06B6D4]" aria-hidden="true" />
                      <span className="text-white font-medium text-base">{role.name}</span>
                    </div>
                    <div className="text-xs font-mono text-zinc-400">
                      {roleRounds.length} rounds · {rolePanels.length} panels · {roleStudents.length} candidates
                    </div>
                  </div>

                  {roleRounds.length === 0 ? (
                    <div className="text-xs font-mono text-zinc-500 py-2">No rounds configured for this role yet.</div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {roleRounds.map((round) => {
                        const roundPanels = rolePanels.filter((p) => p.roundId === round.id);
                        const roundStudents = roleStudents.filter((s) => s.currentRoundId === round.id);
                        const waitingCount = roundStudents.filter((s) => s.status === 'waiting').length;

                        return (
                          <div key={round.id} className="bg-black/50 border border-zinc-800 rounded-md p-3.5 flex flex-col gap-3">
                            <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
                              <div>
                                <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                                  Round {round.roundNumber}
                                </div>
                                <div className="text-sm font-medium text-white">{round.name}</div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {round.isFinal && (
                                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                                    Final
                                  </span>
                                )}
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800">
                                  {waitingCount} waiting
                                </span>
                              </div>
                            </div>

                            {roundPanels.length === 0 ? (
                              <div className="text-xs font-mono text-amber-400/90 flex items-center gap-1.5 py-2">
                                <AlertTriangle size={13} /> No panels generated for this round
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {roundPanels.map((panel) => {
                                  const assignedInt =
                                    panel.interviewer ||
                                    (panel.interviewerId ? interviewerMap.get(panel.interviewerId) : undefined);
                                  const activeCandidate = panel.currentStudentId
                                    ? studentMap.get(panel.currentStudentId)
                                    : undefined;

                                  return (
                                    <div
                                      key={panel.id}
                                      className="bg-zinc-900/70 border border-zinc-800 rounded p-2.5 space-y-1.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-medium text-zinc-100">{panel.label}</span>
                                        <span
                                          className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                                            panel.active === false
                                              ? 'bg-zinc-800 text-zinc-500 border-zinc-700'
                                              : panel.status === 'busy'
                                                ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                                                : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                          }`}
                                        >
                                          {panel.active === false ? 'INACTIVE' : (panel.status || 'idle').toUpperCase()}
                                        </span>
                                      </div>

                                      <div className="text-[11px] font-mono flex items-center gap-1.5">
                                        {assignedInt ? (
                                          <span className="text-zinc-300 flex items-center gap-1">
                                            <CheckCircle2 size={12} className="text-emerald-400 shrink-0" />
                                            {assignedInt.name} ({assignedInt.company})
                                          </span>
                                        ) : (
                                          <span className="text-amber-400 flex items-center gap-1">
                                            <AlertTriangle size={12} className="shrink-0" />
                                            Unassigned
                                          </span>
                                        )}
                                      </div>

                                      {panel.currentStudentId && (
                                        <div className="text-[11px] font-mono text-cyan-300 bg-cyan-950/30 border border-cyan-900/40 rounded px-2 py-1">
                                          Active: {activeCandidate ? `${activeCandidate.rollNo} · ${activeCandidate.name}` : panel.currentStudentId}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {orphanPanels.length > 0 && (
            <div className="bg-amber-950/20 border border-amber-800/40 rounded-md p-3 text-xs font-mono text-amber-300">
              Unlinked Panels ({orphanPanels.length}): {orphanPanels.map((p) => p.label).join(', ')}
            </div>
          )}
        </div>
      </div>

      {/* Interviewers & Eligibility Directory */}
      <div className="bg-black/40 backdrop-blur-xl border border-white/10 rounded-lg p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h4 id="overview-interviewers-heading" className="text-sm font-mono uppercase tracking-widest text-zinc-300 flex items-center gap-2">
            <Users size={15} className="text-[#06B6D4]" /> Interviewers & Panel Mappings ({interviewers.length})
          </h4>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="overview-interviewers-heading"
          className="overflow-auto max-h-72 border border-zinc-800 rounded-md focus:outline-none focus:ring-1 focus:ring-[#06B6D4]"
        >
          <table className="w-full text-left border-separate border-spacing-0 text-xs">
            <caption className="sr-only">Interviewers, assigned panels, and round eligibility</caption>
            <thead className="sticky top-0 z-10 bg-zinc-950 text-zinc-400 font-mono uppercase tracking-wider">
              <tr>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Interviewer</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Company</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Assigned Panels</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Role / Round Eligibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {interviewers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-zinc-500 font-mono">
                    No interviewers imported yet.
                  </td>
                </tr>
              ) : (
                interviewers.map((inv) => {
                  const invPanels = panels.filter(
                    (p) => p.interviewerId === inv.id || p.interviewer?.id === inv.id
                  );
                  const eligList = inv.eligibilities || [];
                  const eligSummary =
                    eligList.length === 0
                      ? 'Not configured'
                      : eligList
                          .map((e) => {
                            const rName = roleMap.get(e.roleId)?.name || 'Role';
                            const rdName = e.roundId ? roundMap.get(e.roundId)?.name || 'Round' : 'All Rounds';
                            return `${rName}: ${rdName}`;
                          })
                          .join(', ');

                  return (
                    <tr key={inv.id} className="hover:bg-white/[0.02]">
                      <th scope="row" className="px-4 py-2.5 font-medium text-white whitespace-nowrap border-b border-zinc-800/50">
                        {inv.name}
                      </th>
                      <td className="px-4 py-2.5 text-zinc-300 border-b border-zinc-800/50 whitespace-nowrap">{inv.company}</td>
                      <td className="px-4 py-2.5 font-mono text-zinc-300 border-b border-zinc-800/50">
                        {invPanels.length > 0 ? (
                          invPanels.map((p) => p.label).join(', ')
                        ) : (
                          <span className="text-amber-400">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-zinc-400 border-b border-zinc-800/50">{eligSummary}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Candidates Roster */}
      <div className="bg-black/40 backdrop-blur-xl border border-white/10 rounded-lg p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h4 id="overview-students-heading" className="text-sm font-mono uppercase tracking-widest text-zinc-300 flex items-center gap-2">
            <GraduationCap size={15} className="text-[#06B6D4]" /> Imported Candidates ({students.length || stats.students})
          </h4>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="overview-students-heading"
          className="overflow-auto max-h-80 border border-zinc-800 rounded-md focus:outline-none focus:ring-1 focus:ring-[#06B6D4]"
        >
          <table className="w-full text-left border-separate border-spacing-0 text-xs">
            <caption className="sr-only">Imported candidates and current round/panel status</caption>
            <thead className="sticky top-0 z-10 bg-zinc-950 text-zinc-400 font-mono uppercase tracking-wider">
              <tr>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Roll No</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Name</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Role</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Current Round</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Panel</th>
                <th scope="col" className="px-4 py-3 border-b border-zinc-800">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-zinc-500 font-mono">
                    No candidates imported for this drive yet.
                  </td>
                </tr>
              ) : (
                students.map((stu) => (
                  <tr key={stu.id} className="hover:bg-white/[0.02]">
                    <th scope="row" className="px-4 py-2.5 font-mono text-zinc-200 whitespace-nowrap border-b border-zinc-800/50">
                      {stu.rollNo}
                    </th>
                    <td className="px-4 py-2.5 text-white font-medium whitespace-nowrap border-b border-zinc-800/50">
                      {stu.name}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300 border-b border-zinc-800/50 whitespace-nowrap">
                      {roleMap.get(stu.roleId)?.name || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300 border-b border-zinc-800/50 whitespace-nowrap">
                      {roundMap.get(stu.currentRoundId)?.name || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-zinc-400 border-b border-zinc-800/50 whitespace-nowrap">
                      {stu.currentPanelId ? panelMap.get(stu.currentPanelId)?.label || 'Assigned' : '—'}
                    </td>
                    <td className="px-4 py-2.5 border-b border-zinc-800/50 whitespace-nowrap">
                      <span className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded border ${getStatusBadgeClass(stu.status)}`}>
                        {stu.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

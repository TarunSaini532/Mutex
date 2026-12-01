'use client';

import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAppStore, DriveState, StudentState } from '@/store';

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { auth, selectedDisplayDriveId, setConnectionState, setDriveState, setStudentState } = useAppStore();
  const socketRef = useRef<Socket | null>(null);
  const selectedDriveIdRef = useRef<string | null>(selectedDisplayDriveId);

  useEffect(() => {
    selectedDriveIdRef.current = selectedDisplayDriveId;
    const socket = socketRef.current;
    if (socket && socket.connected && auth.token && auth.role !== 'student') {
      const payload = selectedDisplayDriveId ? { driveId: selectedDisplayDriveId } : {};
      socket.emit('sync:full_state', payload, (response: { success?: boolean; data?: DriveState }) => {
        if (response?.success && response.data) {
          setDriveState(response.data);
        }
      });
    }
  }, [selectedDisplayDriveId, auth.token, auth.role, setDriveState]);

  useEffect(() => {
    if (!auth.token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnectionState('disconnected');
      return;
    }

    const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

    // Validate token on mount
    fetch(`${url}/api/auth/me`, {
      headers: { Authorization: `Bearer ${auth.token}` },
    })
      .then((res) => {
        if (!res.ok) {
          useAppStore.getState().logout();
        }
      })
      .catch((err) => {
        console.warn(`[SocketProvider] Backend unreachable at ${url}:`, err.message);
      });

    setConnectionState('connecting');

    const socket = io(url, {
      auth: {
        token: auth.token,
      },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socketRef.current = socket;

    const emitFullSync = () => {
      const driveId = selectedDriveIdRef.current;
      const payload = driveId && auth.role !== 'student' ? { driveId } : {};
      socket.emit('sync:full_state', payload, (response: { success?: boolean; data?: StudentState | DriveState }) => {
        if (response?.success && response.data) {
          if (auth.role === 'student') {
            setStudentState(response.data as StudentState);
          } else {
            setDriveState(response.data as DriveState);
          }
        }
      });
    };

    socket.on('connect', () => {
      setConnectionState('connected');
      emitFullSync();
    });

    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') {
        socket.connect();
      }
      setConnectionState('reconnecting');
    });

    socket.on('connect_error', () => {
      setConnectionState('reconnecting');
    });

    socket.on('state_update', (payload) => {
      if (auth.role === 'student') {
        setStudentState(payload);
      } else {
        setDriveState(payload);
      }
    });

    socket.on(
      'panel:state_changed',
      (payload: {
        driveId?: string;
        panelId: string;
        status?: 'idle' | 'busy' | 'paused';
        currentStudentId?: string | null;
        roleId?: string;
        roundId?: string;
      }) => {
        if (auth.role !== 'student') {
          useAppStore.setState((state) => {
            if (!state.driveState) return state;
            if (state.driveState.drive?.id && payload.driveId && state.driveState.drive.id !== payload.driveId) {
              return state;
            }
            const panels = state.driveState.panels.map((p) =>
              p.id === payload.panelId
                ? {
                    ...p,
                    ...(payload.status !== undefined ? { status: payload.status } : {}),
                    ...(payload.currentStudentId !== undefined ? { currentStudentId: payload.currentStudentId } : {}),
                    ...(payload.roleId !== undefined ? { roleId: payload.roleId } : {}),
                    ...(payload.roundId !== undefined ? { roundId: payload.roundId } : {}),
                  }
                : p
            );
            return { driveState: { ...state.driveState, panels } };
          });
          if (auth.role === 'readonly') {
            emitFullSync();
          }
        }
      }
    );

    socket.on(
      'student:status_changed',
      (payload: {
        driveId?: string;
        studentId: string;
        status: string;
        round?: string;
        currentPanelId?: string | null;
        panelJoinedAt?: string | null;
      }) => {
        if (auth.role === 'student') {
          if (payload.studentId === auth.studentId) {
            useAppStore.setState((state) => {
              if (!state.studentState) return state;
              return {
                studentState: {
                  ...state.studentState,
                  status: payload.status,
                  currentRoundId: payload.round ?? state.studentState.currentRoundId,
                  currentPanelId:
                    payload.currentPanelId !== undefined
                      ? payload.currentPanelId
                      : payload.status === 'waiting' ||
                          payload.status === 'shortlisted' ||
                          payload.status === 'rejected' ||
                          payload.status === 'on_hold' ||
                          payload.status === 'absent'
                        ? null
                        : state.studentState.currentPanelId,
                  panelJoinedAt: payload.panelJoinedAt ?? state.studentState.panelJoinedAt,
                },
              };
            });
          }
        } else {
          useAppStore.setState((state) => {
            if (!state.driveState || !state.driveState.students) return state;
            if (state.driveState.drive?.id && payload.driveId && state.driveState.drive.id !== payload.driveId) {
              return state;
            }
            const students = state.driveState.students.map((s) =>
              s.id === payload.studentId
                ? {
                    ...s,
                    status: payload.status,
                    currentRoundId: payload.round ?? s.currentRoundId,
                    currentPanelId:
                      payload.currentPanelId !== undefined
                        ? payload.currentPanelId
                        : payload.status === 'waiting' ||
                            payload.status === 'shortlisted' ||
                            payload.status === 'rejected' ||
                            payload.status === 'on_hold' ||
                            payload.status === 'absent'
                          ? null
                          : s.currentPanelId,
                    panelJoinedAt: payload.panelJoinedAt ?? s.panelJoinedAt,
                    updatedAt: new Date().toISOString(),
                  }
                : s
            );
            return { driveState: { ...state.driveState, students } };
          });
          if (auth.role === 'readonly') {
            emitFullSync();
          }
        }
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [auth.token, auth.role, auth.studentId, setConnectionState, setDriveState, setStudentState]);

  return <>{children}</>;
}

'use client';

import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAppStore } from '@/store';

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { auth, setConnectionState, setDriveState, setStudentState } = useAppStore();
  const socketRef = useRef<Socket | null>(null);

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
      headers: { 'Authorization': `Bearer ${auth.token}` }
    }).then(res => {
      if (!res.ok) {
        useAppStore.getState().logout();
      }
    }).catch(err => console.error('Auth validation failed', err));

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

    socket.on('connect', () => {
      setConnectionState('connected');
      
      // Request initial state upon connection
      socket.emit('sync:full_state', (response: any) => {
        if (response?.success) {
          if (auth.role === 'student') {
            setStudentState(response.data);
          } else {
            setDriveState(response.data);
          }
        }
      });
    });

    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') {
        // the disconnection was initiated by the server, you need to reconnect manually
        socket.connect();
      }
      // else the socket will automatically try to reconnect
      setConnectionState('reconnecting');
    });

    socket.on('connect_error', () => {
      setConnectionState('reconnecting');
    });

    // Real-time state updates
    socket.on('state_update', (payload) => {
      if (auth.role === 'student') {
        setStudentState(payload);
      } else {
        setDriveState(payload);
      }
    });

    socket.on('panel:state_changed', (payload: { panelId: string, status: 'idle' | 'busy', currentStudentId: string | null }) => {
      if (auth.role !== 'student') {
        // Need to update the zustand store directly
        useAppStore.setState((state) => {
          if (!state.driveState) return state;
          const panels = state.driveState.panels.map(p => 
            p.id === payload.panelId 
              ? { ...p, status: payload.status, currentStudentId: payload.currentStudentId }
              : p
          );
          return { driveState: { ...state.driveState, panels } };
        });
      }
    });

    socket.on('student:status_changed', (payload: any) => {
      if (auth.role === 'student') {
        if (payload.studentId === auth.studentId) {
           useAppStore.setState((state) => {
             if (!state.studentState) return state;
             return { studentState: { ...state.studentState, status: payload.status, currentPanelId: payload.currentPanelId, panelJoinedAt: payload.panelJoinedAt } };
           });
        }
      } else {
        useAppStore.setState((state) => {
          if (!state.driveState || !state.driveState.students) return state;
          const students = state.driveState.students.map(s => 
            s.id === payload.studentId
              ? { ...s, status: payload.status, currentPanelId: payload.currentPanelId, panelJoinedAt: payload.panelJoinedAt, updatedAt: new Date().toISOString() }
              : s
          );
          return { driveState: { ...state.driveState, students } };
        });
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [auth.token, auth.role, setConnectionState, setDriveState, setStudentState]);

  return <>{children}</>;
}

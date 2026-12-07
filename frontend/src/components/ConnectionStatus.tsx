import '../styles/components/connection-status.css';
import React from 'react';

interface Props {
  isConnected: boolean;
}

export default function ConnectionStatus({ isConnected }: Props) {
  return (
    <div
      className="c-connection-surface-72f25d41" style={{backgroundColor: isConnected ? '#27ae60' : '#e74c3c'}}
    >
      <div
        className="c-connection-surface-55d4c108" style={{animation: isConnected ? 'pulse 2s infinite' : 'none'}}
      />
      {isConnected ? '실시간 연결 중' : '연결 끊김'}

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>
    </div>
  );
}

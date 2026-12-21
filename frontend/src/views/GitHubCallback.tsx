import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const GitHubCallback: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<string>('Connecting to your GitHub account...');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const registerInstallation = async () => {
      const installationId = searchParams.get('installation_id');
      const state = searchParams.get('state'); // Typically contains the projectId

      if (!installationId) {
        setError('Installation ID was not returned by GitHub. Please try again.');
        return;
      }

      try {
        setStatus('Linking GitHub App installation to your profile...');
        const res = await fetch(`${API_URL}/github/installation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify({ installationId }),
        });

        const data = await res.json();

        if (res.ok && data.success) {
          setStatus('Authentication successful! Redirecting...');
          setTimeout(() => {
            if (state) {
              navigate(`/projects/${state}`);
            } else {
              navigate('/dashboard');
            }
          }, 1500);
        } else {
          setError(data.message || 'Failed to save GitHub installation details.');
        }
      } catch (err) {
        console.error('Callback registration error:', err);
        setError('Unable to reach the server. Please verify your connection.');
      }
    };

    registerInstallation();
  }, [searchParams, navigate]);

  return (
    <div style={styles.container}>
      <div style={styles.glowOrb}></div>
      <div style={styles.card}>
        <span style={styles.icon}>⚡</span>
        <h2 style={styles.title}>GitHub App Authentication</h2>
        
        {!error ? (
          <div style={styles.loadingWrapper}>
            <div style={styles.spinner}></div>
            <p style={styles.statusText}>{status}</p>
          </div>
        ) : (
          <div style={styles.errorWrapper}>
            <p style={styles.errorText}>⚠️ {error}</p>
            <button onClick={() => navigate('/dashboard')} style={styles.btn}>
              Return to Dashboard
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const styles: { [key: string]: React.CSSProperties } = {
  container: {
    height: '100vh',
    backgroundColor: '#0a0b0d',
    backgroundImage: 'radial-gradient(ellipse at top, #11141a, #07080a)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: '"Outfit", "Inter", sans-serif',
    color: '#ffffff',
    position: 'relative',
    overflow: 'hidden',
  },
  glowOrb: {
    position: 'absolute',
    width: '400px',
    height: '400px',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(99, 102, 241, 0.08) 0%, rgba(0, 0, 0, 0) 70%)',
    top: '30%',
    left: '35%',
    filter: 'blur(50px)',
    pointerEvents: 'none',
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    backdropFilter: 'blur(16px)',
    borderRadius: '16px',
    padding: '40px 32px',
    width: '100%',
    maxWidth: '440px',
    textAlign: 'center',
    boxShadow: '0 20px 40px rgba(0, 0, 0, 0.3)',
    zIndex: 1,
  },
  icon: {
    fontSize: '40px',
    display: 'block',
    marginBottom: '16px',
  },
  title: {
    fontSize: '24px',
    fontWeight: 600,
    margin: '0 0 24px',
    letterSpacing: '-0.5px',
    color: '#f8fafc',
  },
  loadingWrapper: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '20px',
  },
  spinner: {
    width: '36px',
    height: '36px',
    border: '3px solid rgba(99, 102, 241, 0.15)',
    borderTop: '3px solid #818cf8',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  statusText: {
    fontSize: '14px',
    color: '#94a3b8',
    margin: 0,
  },
  errorWrapper: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '24px',
  },
  errorText: {
    fontSize: '14px',
    color: '#f87171',
    lineHeight: '1.5',
    margin: 0,
  },
  btn: {
    backgroundColor: '#4f46e5',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
};

// Add global styles for spinning if not already present
if (typeof document !== 'undefined') {
  const styleSheet = document.createElement('style');
  styleSheet.type = 'text/css';
  styleSheet.innerText = `
    @keyframes spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }
  `;
  document.head.appendChild(styleSheet);
}

import React from 'react';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle: string;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({ children, title, subtitle }) => {
  return (
    <div style={styles.container}>
      {/* Background Glowing Ambient Orbs */}
      <div style={styles.glowOrb1}></div>
      <div style={styles.glowOrb2}></div>

      {/* Auth Card Container */}
      <div style={styles.card}>
        <div style={styles.header}>
          <div style={styles.logoContainer}>
            <span style={styles.logoIcon}>☁️</span>
            <span style={styles.logoText}>AI CLOUD ENGINEER</span>
          </div>
          <h1 style={styles.title}>{title}</h1>
          <p style={styles.subtitle}>{subtitle}</p>
        </div>

        <div style={styles.body}>
          {children}
        </div>
      </div>
    </div>
  );
};

const styles: { [key: string]: React.CSSProperties } = {
  container: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0a0b0d',
    backgroundImage: 'radial-gradient(ellipse at top, #11141a, #07080a)',
    fontFamily: '"Outfit", "Inter", sans-serif',
    padding: '24px',
    position: 'relative',
    overflow: 'hidden',
    color: '#ffffff',
  },
  glowOrb1: {
    position: 'absolute',
    width: '400px',
    height: '400px',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(99, 102, 241, 0.15) 0%, rgba(0, 0, 0, 0) 70%)',
    top: '-10%',
    left: '20%',
    filter: 'blur(40px)',
    pointerEvents: 'none',
  },
  glowOrb2: {
    position: 'absolute',
    width: '500px',
    height: '500px',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(168, 85, 247, 0.1) 0%, rgba(0, 0, 0, 0) 70%)',
    bottom: '-10%',
    right: '15%',
    filter: 'blur(50px)',
    pointerEvents: 'none',
  },
  card: {
    position: 'relative',
    width: '100%',
    maxWidth: '440px',
    backgroundColor: 'rgba(20, 22, 28, 0.75)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '16px',
    padding: '40px',
    boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    zIndex: 1,
  },
  header: {
    textAlign: 'center',
    marginBottom: '32px',
  },
  logoContainer: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    border: '1px solid rgba(99, 102, 241, 0.2)',
    padding: '6px 12px',
    borderRadius: '20px',
    marginBottom: '16px',
  },
  logoIcon: {
    fontSize: '14px',
  },
  logoText: {
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '1.5px',
    color: '#818cf8',
  },
  title: {
    fontSize: '24px',
    fontWeight: 600,
    marginBottom: '8px',
    letterSpacing: '-0.5px',
    color: '#f8fafc',
  },
  subtitle: {
    fontSize: '14px',
    color: '#94a3b8',
    lineHeight: '1.5',
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
};

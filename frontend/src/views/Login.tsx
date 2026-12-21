import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AuthLayout } from '../components/AuthLayout';

export const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const { login, error, loading, clearError, user } = useAuth();
  const navigate = useNavigate();

  // If user is already authenticated, redirect to dashboard
  useEffect(() => {
    if (user) {
      navigate('/dashboard');
    }
    return () => {
      clearError();
    };
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    // Front-end Validation
    if (!email || !password) {
      setValidationError('Please fill in all credentials fields');
      return;
    }

    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      // Error is stored and handled in Context
    }
  };

  return (
    <AuthLayout title="Welcome Back" subtitle="Log in to manage your cloud infrastructure">
      <form onSubmit={handleSubmit} style={styles.form}>
        {/* Error Messaging Alerts */}
        {(validationError || error) && (
          <div style={styles.errorAlert}>
            <span>⚠️</span>
            <div style={styles.errorText}>{validationError || error}</div>
          </div>
        )}

        {/* Email Field */}
        <div style={styles.fieldGroup}>
          <label htmlFor="email" style={styles.label}>Email Address</label>
          <input
            id="email"
            type="email"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={styles.input}
          />
        </div>

        {/* Password Field */}
        <div style={styles.fieldGroup}>
          <div style={styles.passwordHeader}>
            <label htmlFor="password" style={styles.label}>Password</label>
          </div>
          <input
            id="password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={styles.input}
          />
        </div>

        {/* Submit Action Button */}
        <button
          type="submit"
          disabled={loading}
          style={loading ? { ...styles.button, ...styles.buttonDisabled } : styles.button}
        >
          {loading ? 'Logging in...' : 'Sign In'}
        </button>
      </form>

      {/* Footer Switch Link */}
      <div style={styles.footer}>
        Don't have an account?{' '}
        <Link to="/register" style={styles.link} onClick={clearError}>
          Sign Up
        </Link>
      </div>
    </AuthLayout>
  );
};

const styles: { [key: string]: React.CSSProperties } = {
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  errorAlert: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.2)',
    padding: '12px 16px',
    borderRadius: '8px',
    color: '#f87171',
    fontSize: '13px',
  },
  errorText: {
    lineHeight: '1.4',
  },
  fieldGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  label: {
    fontSize: '13px',
    fontWeight: 500,
    color: '#cbd5e1',
  },
  passwordHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  input: {
    width: '100%',
    backgroundColor: '#0f1115',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '8px',
    padding: '12px 16px',
    color: '#ffffff',
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
  },
  button: {
    width: '100%',
    backgroundColor: '#4f46e5',
    border: 'none',
    borderRadius: '8px',
    padding: '14px',
    color: '#ffffff',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s ease, transform 0.1s ease',
    marginTop: '8px',
  },
  buttonDisabled: {
    backgroundColor: 'rgba(79, 70, 229, 0.5)',
    cursor: 'not-allowed',
  },
  footer: {
    fontSize: '13px',
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: '8px',
  },
  link: {
    color: '#818cf8',
    textDecoration: 'none',
    fontWeight: 600,
  },
};

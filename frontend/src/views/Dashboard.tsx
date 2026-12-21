import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Backend Base API URL
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

interface Environment {
  id: string;
  name: string;
  status: string;
}

interface Project {
  _id: string;
  name: string;
  description: string;
  environments: Environment[];
  createdAt: string;
}

export const Dashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const navigate = useNavigate();

  // Load Projects
  const fetchProjects = async () => {
    try {
      const res = await fetch(`${API_URL}/projects`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setProjects(data.projects);
      } else {
        setError(data.message || 'Failed to fetch projects.');
      }
    } catch (err) {
      setError('Connection to backend server failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  // Create Project
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!newProjectName.trim()) {
      setCreateError('Project name is required.');
      return;
    }

    setCreating(true);
    try {
      const res = await fetch(`${API_URL}/projects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ name: newProjectName, description: newProjectDesc }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setProjects((prev) => [data.project, ...prev]);
        setIsModalOpen(false);
        setNewProjectName('');
        setNewProjectDesc('');
      } else {
        setCreateError(data.message || 'Failed to create project.');
      }
    } catch (err) {
      setCreateError('Connection to server failed.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={styles.container}>
      {/* Background Orbs */}
      <div style={styles.glowOrb1}></div>
      <div style={styles.glowOrb2}></div>

      {/* Main Grid Layout */}
      <div style={styles.dashboardGrid}>
        
        {/* Sidebar Panel */}
        <aside style={styles.sidebar}>
          <div style={styles.sidebarHeader}>
            <span style={styles.logoIcon}>☁️</span>
            <span style={styles.logoText}>AI CLOUD ENGINEER</span>
          </div>

          <div style={styles.sidebarUser}>
            <div style={styles.avatar}>{user?.name.charAt(0).toUpperCase()}</div>
            <div style={styles.userInfo}>
              <div style={styles.userName}>{user?.name}</div>
              <div style={styles.userEmail}>{user?.email}</div>
            </div>
          </div>

          <nav style={styles.navMenu}>
            <div style={{ ...styles.navItem, ...styles.navActive }}>
              <span>📂</span> Projects
            </div>
          </nav>

          <button onClick={logout} style={styles.logoutBtn}>
            🚪 Sign Out
          </button>
        </aside>

        {/* Content Panel */}
        <main style={styles.mainContent}>
          <header style={styles.header}>
            <div>
              <h1 style={styles.title}>Projects</h1>
              <p style={styles.subtitle}>Deploy and monitor your cloud architectures</p>
            </div>
            <button onClick={() => setIsModalOpen(true)} style={styles.createBtn}>
              + New Project
            </button>
          </header>

          {/* Metrics Overview */}
          <section style={styles.metricsRow}>
            <div style={styles.metricCard}>
              <div style={styles.metricLabel}>Total Projects</div>
              <div style={styles.metricValue}>{projects.length}</div>
            </div>
            <div style={styles.metricCard}>
              <div style={styles.metricLabel}>Active Environments</div>
              <div style={styles.metricValue}>{projects.length * 3}</div>
            </div>
            <div style={styles.metricCard}>
              <div style={styles.metricLabel}>AWS Services Deployed</div>
              <div style={styles.metricValue}>0</div>
            </div>
          </section>

          {/* Project Workspace */}
          {loading ? (
            <div style={styles.loadingState}>
              <div style={styles.spinner}></div>
              <p>Retrieving your projects...</p>
            </div>
          ) : error ? (
            <div style={styles.errorState}>
              <p>⚠️ {error}</p>
              <button onClick={fetchProjects} style={styles.retryBtn}>Retry</button>
            </div>
          ) : projects.length === 0 ? (
            <div style={styles.emptyState}>
              <span style={styles.emptyIcon}>📂</span>
              <h3>No projects discovered</h3>
              <p>Create your first project to connect your repository and deploy to AWS.</p>
              <button onClick={() => setIsModalOpen(true)} style={styles.createBtn}>
                Get Started
              </button>
            </div>
          ) : (
            <div style={styles.projectGrid}>
              {projects.map((project) => (
                <div
                  key={project._id}
                  onClick={() => navigate(`/projects/${project._id}`)}
                  style={styles.projectCard}
                >
                  <div style={styles.projectCardHeader}>
                    <h3 style={styles.projectName}>{project.name}</h3>
                    <span style={styles.chevron}>→</span>
                  </div>
                  <p style={styles.projectDesc}>
                    {project.description || 'No description provided.'}
                  </p>
                  
                  <div style={styles.envTags}>
                    {project.environments.map((env) => (
                      <span key={env.id || env.name} style={styles.envTag}>
                        <span style={styles.statusDot}></span>
                        {env.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Modern Creation Modal */}
      {isModalOpen && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h2>Create New Project</h2>
              <button onClick={() => setIsModalOpen(false)} style={styles.closeBtn}>×</button>
            </div>

            <form onSubmit={handleCreateProject} style={styles.modalForm}>
              {createError && (
                <div style={styles.modalError}>
                  <span>⚠️</span> {createError}
                </div>
              )}

              <div style={styles.formGroup}>
                <label style={styles.modalLabel}>Project Name</label>
                <input
                  type="text"
                  placeholder="e.g. Ecommerce Platform"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  style={styles.modalInput}
                  disabled={creating}
                  required
                />
              </div>

              <div style={styles.formGroup}>
                <label style={styles.modalLabel}>Description</label>
                <textarea
                  placeholder="Optional project description..."
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  style={styles.modalTextarea}
                  disabled={creating}
                  rows={3}
                />
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  style={styles.cancelBtn}
                  disabled={creating}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.submitBtn} disabled={creating}>
                  {creating ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const styles: { [key: string]: React.CSSProperties } = {
  container: {
    minHeight: '100vh',
    backgroundColor: '#0a0b0d',
    backgroundImage: 'radial-gradient(ellipse at top, #11141a, #07080a)',
    fontFamily: '"Outfit", "Inter", sans-serif',
    color: '#ffffff',
    position: 'relative',
    overflow: 'hidden',
  },
  glowOrb1: {
    position: 'absolute',
    width: '500px',
    height: '500px',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(99, 102, 241, 0.08) 0%, rgba(0, 0, 0, 0) 70%)',
    top: '-10%',
    left: '10%',
    filter: 'blur(50px)',
    pointerEvents: 'none',
  },
  glowOrb2: {
    position: 'absolute',
    width: '600px',
    height: '600px',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(168, 85, 247, 0.06) 0%, rgba(0, 0, 0, 0) 70%)',
    bottom: '-10%',
    right: '10%',
    filter: 'blur(60px)',
    pointerEvents: 'none',
  },
  dashboardGrid: {
    display: 'grid',
    gridTemplateColumns: '260px 1fr',
    minHeight: '100vh',
    position: 'relative',
    zIndex: 1,
  },
  sidebar: {
    borderRight: '1px solid rgba(255, 255, 255, 0.06)',
    backgroundColor: 'rgba(15, 17, 22, 0.6)',
    backdropFilter: 'blur(10px)',
    padding: '30px 24px',
    display: 'flex',
    flexDirection: 'column',
  },
  sidebarHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '40px',
  },
  logoIcon: {
    fontSize: '20px',
  },
  logoText: {
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '1px',
    color: '#818cf8',
  },
  sidebarUser: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '16px',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    borderRadius: '12px',
    marginBottom: '32px',
  },
  avatar: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    backgroundColor: '#4f46e5',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 600,
    fontSize: '15px',
  },
  userInfo: {
    overflow: 'hidden',
  },
  userName: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#f8fafc',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  userEmail: {
    fontSize: '11px',
    color: '#94a3b8',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  navMenu: {
    flexGrow: 1,
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px 16px',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: 500,
    color: '#94a3b8',
    cursor: 'pointer',
  },
  navActive: {
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    color: '#818cf8',
    border: '1px solid rgba(99, 102, 241, 0.15)',
  },
  logoutBtn: {
    backgroundColor: 'transparent',
    border: 'none',
    color: '#f87171',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    textAlign: 'left',
    padding: '12px 16px',
  },
  mainContent: {
    padding: '48px',
    maxWidth: '1200px',
    width: '100%',
    boxSizing: 'border-box',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '40px',
  },
  title: {
    fontSize: '32px',
    fontWeight: 600,
    margin: 0,
    letterSpacing: '-0.8px',
  },
  subtitle: {
    fontSize: '15px',
    color: '#94a3b8',
    margin: '6px 0 0',
  },
  createBtn: {
    backgroundColor: '#4f46e5',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '12px 20px',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  metricsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '24px',
    marginBottom: '40px',
  },
  metricCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    borderRadius: '12px',
    padding: '24px',
  },
  metricLabel: {
    fontSize: '13px',
    color: '#94a3b8',
    marginBottom: '8px',
    fontWeight: 500,
  },
  metricValue: {
    fontSize: '28px',
    fontWeight: 700,
    color: '#f8fafc',
  },
  loadingState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '80px 0',
    color: '#94a3b8',
  },
  spinner: {
    width: '32px',
    height: '32px',
    border: '3px solid rgba(99, 102, 241, 0.15)',
    borderTop: '3px solid #818cf8',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
    marginBottom: '16px',
  },
  errorState: {
    textAlign: 'center',
    padding: '60px 0',
    color: '#f87171',
  },
  retryBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '6px',
    padding: '8px 16px',
    color: '#ffffff',
    cursor: 'pointer',
    marginTop: '12px',
  },
  emptyState: {
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    border: '1px dashed rgba(255, 255, 255, 0.1)',
    borderRadius: '16px',
    textAlign: 'center',
    padding: '80px 40px',
  },
  emptyIcon: {
    fontSize: '48px',
    display: 'block',
    marginBottom: '20px',
  },
  projectGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
    gap: '24px',
  },
  projectCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid rgba(255, 255, 255, 0.06)',
    borderRadius: '12px',
    padding: '28px',
    cursor: 'pointer',
    transition: 'transform 0.2s ease, border-color 0.2s ease, background-color 0.2s ease',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    position: 'relative',
  },
  projectCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  projectName: {
    fontSize: '18px',
    fontWeight: 600,
    margin: 0,
    color: '#f1f5f9',
  },
  chevron: {
    fontSize: '16px',
    color: '#64748b',
    transition: 'transform 0.2s',
  },
  projectDesc: {
    fontSize: '14px',
    color: '#94a3b8',
    margin: 0,
    lineHeight: '1.5',
    flexGrow: 1,
    minHeight: '42px',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  envTags: {
    display: 'flex',
    gap: '10px',
    flexWrap: 'wrap',
  },
  envTag: {
    fontSize: '11px',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid rgba(255, 255, 255, 0.06)',
    padding: '4px 8px',
    borderRadius: '12px',
    color: '#cbd5e1',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
  },
  statusDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    backgroundColor: '#22c55e',
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  modal: {
    backgroundColor: '#0f1115',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '16px',
    width: '100%',
    maxWidth: '480px',
    padding: '32px',
    boxShadow: '0 10px 40px rgba(0, 0, 0, 0.5)',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '24px',
  },
  closeBtn: {
    backgroundColor: 'transparent',
    border: 'none',
    color: '#64748b',
    fontSize: '24px',
    cursor: 'pointer',
  },
  modalForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  modalError: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.2)',
    borderRadius: '8px',
    color: '#f87171',
    padding: '12px',
    fontSize: '13px',
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  modalLabel: {
    fontSize: '13px',
    fontWeight: 500,
    color: '#cbd5e1',
  },
  modalInput: {
    backgroundColor: '#07080a',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '8px',
    padding: '12px',
    color: '#ffffff',
    fontSize: '14px',
    outline: 'none',
  },
  modalTextarea: {
    backgroundColor: '#07080a',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '8px',
    padding: '12px',
    color: '#ffffff',
    fontSize: '14px',
    outline: 'none',
    resize: 'none',
    fontFamily: 'inherit',
  },
  modalFooter: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '12px',
    marginTop: '12px',
  },
  cancelBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    color: '#cbd5e1',
    borderRadius: '8px',
    padding: '10px 16px',
    cursor: 'pointer',
    fontSize: '13px',
  },
  submitBtn: {
    backgroundColor: '#4f46e5',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '10px 20px',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: 600,
  },
};

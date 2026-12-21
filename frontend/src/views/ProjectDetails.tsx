import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

interface Environment {
  _id: string;
  name: string;
  status: string;
  variables: { key: string; value: string }[];
  secrets: { key: string; value: string }[];
}

interface Project {
  _id: string;
  name: string;
  description: string;
  environments: Environment[];
  githubRepositoryId?: string | null;
  githubRepositoryName?: string | null;
  githubRepositoryUrl?: string | null;
  githubDefaultBranch?: string | null;
}

interface InfrastructureResource {
  id: string;
  name: string;
  category: 'compute' | 'storage' | 'database' | 'networking' | 'security' | 'monitoring' | 'cdn';
  cloudProvider: string;
  service: string;
  applicationComponent: 'frontend' | 'backend' | 'database' | 'platform-core' | 'security' | 'observability';
  action: 'create' | 'modify' | 'destroy';
  rationale: string;
  configuration: Record<string, any>;
  estimatedMonthlyCost: {
    min: number;
    max: number;
    currency: string;
    description?: string;
  };
  risks: string[];
}

interface InfrastructurePlan {
  _id: string;
  version: number;
  status: 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'superseded';
  targetCloud: string;
  architectureTopology: {
    type: 'serverless' | 'containerized' | 'static-cdn' | 'hybrid';
    summary: string;
  };
  estimatedMonthlyCost: {
    min: number;
    max: number;
    currency: string;
  };
  resources: InfrastructureResource[];
  warnings: string[];
  createdAt: string;
}

export const ProjectDetails: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Tabs
  const [activeTab, setActiveTab] = useState<'environments' | 'repository' | 'settings'>('environments');

  // Environment Actions
  const [newEnvName, setNewEnvName] = useState('');
  const [creatingEnv, setCreatingEnv] = useState(false);
  const [createEnvError, setCreateEnvError] = useState<string | null>(null);
  const [expandedEnv, setExpandedEnv] = useState<string | null>(null);

  // Repository Analysis & AI Model States
  const [analysisLoading, setAnalysisLoading] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisFacts, setAnalysisFacts] = useState<any>(null);
  const [analysisModel, setAnalysisModel] = useState<any>(null);

  // Infrastructure Planning States (Phase 6)
  const [infraPlan, setInfraPlan] = useState<InfrastructurePlan | null>(null);
  const [infraPlanLoading, setInfraPlanLoading] = useState<boolean>(false);
  const [generatingPlan, setGeneratingPlan] = useState<boolean>(false);
  const [infraPlanError, setInfraPlanError] = useState<string | null>(null);
  const [infraPlanSuccessMsg, setInfraPlanSuccessMsg] = useState<string | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [expandedResourceId, setExpandedResourceId] = useState<string | null>(null);
  
  // AI Config Inputs
  const [selectedProvider, setSelectedProvider] = useState<'ollama' | 'openrouter' | 'custom' | 'bedrock'>('openrouter');
  const [modelName, setModelName] = useState<string>('meta-llama/llama-3.3-70b-instruct');
  const [endpointUrl, setEndpointUrl] = useState<string>('https://openrouter.ai/api/v1/chat/completions');
  const [awsRegion, setAwsRegion] = useState<string>('us-east-1');
  
  // Credentials Inputs
  const [apiKey, setApiKey] = useState<string>('');
  const [apiSecret, setApiSecret] = useState<string>('');
  const [awsAccessKey, setAwsAccessKey] = useState<string>('');
  const [awsSecretKey, setAwsSecretKey] = useState<string>('');
  const [savingSecrets, setSavingSecrets] = useState<boolean>(false);
  const [secretsSuccessMsg, setSecretsSuccessMsg] = useState<string | null>(null);

  // Project Delete Actions
  const [deletingProject, setDeletingProject] = useState(false);

  const navigate = useNavigate();

  // GitHub Integration State
  const [appSlug, setAppSlug] = useState<string>('');
  const [isInstalled, setIsInstalled] = useState<boolean>(false);
  const [repos, setRepos] = useState<{ id: string; name: string; url: string; defaultBranch: string }[]>([]);
  const [loadingGithub, setLoadingGithub] = useState<boolean>(false);
  const [githubError, setGithubError] = useState<string | null>(null);

  // Selected values for linking
  const [selectedRepoName, setSelectedRepoName] = useState<string>('');
  const [branches, setBranches] = useState<{ name: string }[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [loadingBranches, setLoadingBranches] = useState<boolean>(false);
  const [linkingRepo, setLinkingRepo] = useState<boolean>(false);

  const fetchGithubDetails = async () => {
    setLoadingGithub(true);
    setGithubError(null);
    try {
      // Fetch App Slug configuration
      const metaRes = await fetch(`${API_URL}/github/metadata`, {
        credentials: 'include',
      });
      const metaData = await metaRes.json();
      if (metaRes.ok && metaData.success) {
        setAppSlug(metaData.slug);
      }

      // Fetch user's repositories
      const reposRes = await fetch(`${API_URL}/github/repos`, {
        credentials: 'include',
      });
      const reposData = await reposRes.json();
      if (reposRes.ok && reposData.success) {
        setIsInstalled(reposData.installed);
        setRepos(reposData.repositories);
      } else {
        setGithubError(reposData.message || 'Failed to retrieve repositories.');
      }
    } catch (err) {
      setGithubError('Failed to connect to the backend server.');
    } finally {
      setLoadingGithub(false);
    }
  };

  const fetchAnalysis = async (envId: string) => {
    try {
      const res = await fetch(`${API_URL}/projects/${projectId}/environments/${envId}/analysis`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAnalysisFacts(data.facts?.facts || null);
        setAnalysisModel(data.model?.model || null);
        if (data.facts?.status === 'failed') {
          setAnalysisError(data.facts.error || 'Repository facts scanning failed.');
        } else if (data.model?.status === 'failed') {
          setAnalysisError(data.model.error || 'AI Application modeling failed.');
        }
      }
    } catch (err) {
      console.error('Failed to fetch analysis details:', err);
    }
  };

  const triggerAnalysis = async (envId: string) => {
    setAnalysisLoading(true);
    setAnalysisError(null);
    setAnalysisFacts(null);
    setAnalysisModel(null);
    
    try {
      const res = await fetch(`${API_URL}/projects/${projectId}/environments/${envId}/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          aiProvider: selectedProvider,
          modelName: modelName,
          endpointUrl: selectedProvider === 'ollama' ? endpointUrl : (selectedProvider === 'custom' ? endpointUrl : undefined),
          region: selectedProvider === 'bedrock' ? awsRegion : undefined,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setAnalysisFacts(data.facts);
        setAnalysisModel(data.model);
        fetchInfrastructurePlan(envId);
      } else {
        setAnalysisError(data.message || 'Analysis trigger failed.');
      }
    } catch (err) {
      setAnalysisError('Connection error while triggering analysis.');
    } finally {
      setAnalysisLoading(false);
    }
  };

  const fetchInfrastructurePlan = async (envId: string) => {
    setInfraPlanLoading(true);
    try {
      const res = await fetch(`${API_URL}/projects/${projectId}/environments/${envId}/plan`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setInfraPlan(data.plan || null);
      }
    } catch (err) {
      console.error('Failed to fetch infrastructure plan:', err);
    } finally {
      setInfraPlanLoading(false);
    }
  };

  const generateInfrastructurePlan = async (envId: string) => {
    setGeneratingPlan(true);
    setInfraPlanError(null);
    setInfraPlanSuccessMsg(null);
    try {
      const res = await fetch(`${API_URL}/projects/${projectId}/environments/${envId}/plan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setInfraPlan(data.plan);
        setInfraPlanSuccessMsg(`Infrastructure Plan v${data.plan.version} generated successfully!`);
        setTimeout(() => setInfraPlanSuccessMsg(null), 5000);
      } else {
        setInfraPlanError(data.message || 'Failed to generate infrastructure plan.');
      }
    } catch (err) {
      setInfraPlanError('Connection error while generating infrastructure plan.');
    } finally {
      setGeneratingPlan(false);
    }
  };

  const saveLocalSecrets = async (service: 'bedrock' | 'custom-ai' | 'openrouter', key: string, value: string) => {
    if (!value) return;
    setSavingSecrets(true);
    setSecretsSuccessMsg(null);
    try {
      const res = await fetch(`${API_URL}/projects/secrets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ service, key, value }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSecretsSuccessMsg(`Key "${key}" successfully saved to local OS Keychain!`);
        setTimeout(() => setSecretsSuccessMsg(null), 5000);
      } else {
        alert(data.message || 'Failed to save local secret.');
      }
    } catch (err) {
      alert('Connection error while saving local secret.');
    } finally {
      setSavingSecrets(false);
    }
  };

  // Load analysis and infrastructure plan results when environment is expanded
  useEffect(() => {
    if (expandedEnv) {
      setAnalysisFacts(null);
      setAnalysisModel(null);
      setAnalysisError(null);
      setInfraPlan(null);
      setInfraPlanError(null);
      fetchAnalysis(expandedEnv);
      fetchInfrastructurePlan(expandedEnv);
    }
  }, [expandedEnv]);

  useEffect(() => {
    if (activeTab === 'repository') {
      fetchGithubDetails();
    }
  }, [activeTab]);

  // Load branches when repository is selected
  useEffect(() => {
    if (!selectedRepoName) {
      setBranches([]);
      setSelectedBranch('');
      return;
    }

    const fetchBranches = async () => {
      setLoadingBranches(true);
      try {
        const [owner, repoName] = selectedRepoName.split('/');
        const res = await fetch(`${API_URL}/github/repos/${owner}/${repoName}/branches`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setBranches(data.branches);
          
          const currentRepo = repos.find((r) => r.name === selectedRepoName);
          if (currentRepo) {
            setSelectedBranch(currentRepo.defaultBranch);
          } else if (data.branches.length > 0) {
            setSelectedBranch(data.branches[0].name);
          }
        } else {
          alert(data.message || 'Failed to retrieve repository branches.');
        }
      } catch (err) {
        alert('Failed to connect to server while fetching branches.');
      } finally {
        setLoadingBranches(false);
      }
    };

    fetchBranches();
  }, [selectedRepoName, repos]);

  const handleLinkRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepoName || !selectedBranch) return;

    const currentRepo = repos.find((r) => r.name === selectedRepoName);
    if (!currentRepo) return;

    setLinkingRepo(true);
    try {
      const res = await fetch(`${API_URL}/github/projects/${projectId}/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          repoId: currentRepo.id,
          repoName: currentRepo.name,
          repoUrl: currentRepo.url,
          defaultBranch: selectedBranch,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        await fetchProjectDetails();
      } else {
        alert(data.message || 'Failed to link repository.');
      }
    } catch (err) {
      alert('Connection error while linking repository.');
    } finally {
      setLinkingRepo(false);
    }
  };

  const handleUnlinkRepository = async () => {
    const confirmUnlink = window.confirm(
      'Are you absolutely sure you want to unlink the repository? This will disable deployments and automated CI builds.'
    );
    if (!confirmUnlink) return;

    setLinkingRepo(true);
    try {
      const res = await fetch(`${API_URL}/github/projects/${projectId}/unlink`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSelectedRepoName('');
        setBranches([]);
        setSelectedBranch('');
        await fetchProjectDetails();
      } else {
        alert(data.message || 'Failed to unlink repository.');
      }
    } catch (err) {
      alert('Connection error while unlinking repository.');
    } finally {
      setLinkingRepo(false);
    }
  };

  const fetchProjectDetails = async () => {
    try {
      const res = await fetch(`${API_URL}/projects/${projectId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setProject(data.project);
        if (data.project.environments && data.project.environments.length > 0) {
          setExpandedEnv((prev) => prev || data.project.environments[0]._id);
        }
      } else {
        setError(data.message || 'Failed to retrieve project details.');
      }
    } catch (err) {
      setError('Connection to backend server failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjectDetails();
  }, [projectId]);

  // Create Custom Environment
  const handleCreateEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateEnvError(null);
    if (!newEnvName.trim()) return;

    setCreatingEnv(true);
    try {
      const res = await fetch(`${API_URL}/projects/${projectId}/environments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ name: newEnvName }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        // Refresh project details
        await fetchProjectDetails();
        setNewEnvName('');
      } else {
        setCreateEnvError(data.message || 'Failed to create environment.');
      }
    } catch (err) {
      setCreateEnvError('Connection to server failed.');
    } finally {
      setCreatingEnv(false);
    }
  };

  // Delete Project
  const handleDeleteProject = async () => {
    const confirmDelete = window.confirm(
      `Are you absolutely sure you want to delete project "${project?.name}"? This action will permanently destroy all associated environments and secrets.`
    );
    if (!confirmDelete) return;

    setDeletingProject(true);
    try {
      const res = await fetch(`${API_URL}/projects/${projectId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        navigate('/dashboard');
      } else {
        alert(data.message || 'Failed to delete project.');
      }
    } catch (err) {
      alert('Connection to server failed.');
    } finally {
      setDeletingProject(false);
    }
  };

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner}></div>
        <p>Retrieving project details...</p>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div style={styles.errorContainer}>
        <p style={styles.errorText}>⚠️ {error || 'Project not found'}</p>
        <Link to="/dashboard" style={styles.backBtn}>
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.glowOrb}></div>

      <div style={styles.workspace}>
        {/* Navigation Breadcrumb */}
        <div style={styles.breadcrumb}>
          <Link to="/dashboard" style={styles.breadcrumbLink}>
            ← Projects
          </Link>
          <span style={styles.dividerSlash}>/</span>
          <span style={styles.breadcrumbCurrent}>{project.name}</span>
        </div>

        {/* Project Header */}
        <header style={styles.header}>
          <h1 style={styles.title}>{project.name}</h1>
          <p style={styles.subtitle}>{project.description || 'No description provided.'}</p>
        </header>

        {/* Tab Selection */}
        <nav style={styles.tabsRow}>
          <button
            onClick={() => setActiveTab('environments')}
            style={activeTab === 'environments' ? { ...styles.tab, ...styles.activeTab } : styles.tab}
          >
            📋 Environments
          </button>
          <button
            onClick={() => setActiveTab('repository')}
            style={activeTab === 'repository' ? { ...styles.tab, ...styles.activeTab } : styles.tab}
          >
            🔗 GitHub Repository
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            style={activeTab === 'settings' ? { ...styles.tab, ...styles.activeTab } : styles.tab}
          >
            ⚙️ Settings
          </button>
        </nav>

        {/* Tab Main Workspaces */}
        <div style={styles.tabContent}>
          {/* Environments Workspace */}
          {activeTab === 'environments' && (
            <div style={styles.envWorkspace}>
              <div style={styles.envGrid}>
                {project.environments.map((env) => {
                  const isExpanded = expandedEnv === env._id;
                  return (
                    <div key={env._id} style={styles.envCard}>
                      <div
                        onClick={() => setExpandedEnv(isExpanded ? null : env._id)}
                        style={styles.envCardHeader}
                      >
                        <div style={styles.envInfo}>
                          <span style={styles.envStatusLight}></span>
                          <h3 style={styles.envName}>{env.name}</h3>
                        </div>
                        <span style={styles.expandChevron}>{isExpanded ? '▲' : '▼'}</span>
                      </div>

                       {isExpanded && (
                        <div style={styles.envDetails}>
                          <div style={styles.detailsRow}>
                            <span style={styles.detailsLabel}>Deployment Status:</span>
                            <span style={styles.detailsValue}>{env.status.toUpperCase()}</span>
                          </div>

                          {/* Repository Analysis & AI modeling section */}
                          <div style={styles.analysisSection}>
                            <h4 style={styles.sectionHeader}>AI Application Understanding (Phase 4 & 5)</h4>
                            
                            {!project.githubRepositoryName ? (
                              <div style={styles.alertWarning}>
                                ⚠️ No GitHub repository linked to this project. Please connect a repository under the <strong>Repository</strong> tab to enable analysis.
                              </div>
                            ) : (
                              <div>
                                {/* AI Config Panel */}
                                <div style={styles.analysisConfigPanel}>
                                  <h5 style={styles.configTitle}>AI Configuration</h5>
                                  
                                  <div style={styles.configGrid}>
                                    <div style={styles.configField}>
                                      <label style={styles.fieldLabel}>AI Provider</label>
                                      <select
                                        value={selectedProvider}
                                        onChange={(e) => {
                                          const val = e.target.value as any;
                                          setSelectedProvider(val);
                                          // Set defaults for ease of use
                                          if (val === 'openrouter') {
                                            setModelName('meta-llama/llama-3.3-70b-instruct');
                                            setEndpointUrl('https://openrouter.ai/api/v1/chat/completions');
                                          } else if (val === 'ollama') {
                                            setModelName('llama3');
                                            setEndpointUrl('http://localhost:11434');
                                          } else if (val === 'custom') {
                                            setModelName('gpt-4o');
                                            setEndpointUrl('https://api.openai.com/v1/chat/completions');
                                          } else if (val === 'bedrock') {
                                            setModelName('meta.llama3-70b-instruct-v1:0');
                                            setAwsRegion('us-east-1');
                                          }
                                        }}
                                        style={styles.selectInput}
                                      >
                                        <option value="openrouter">🌐 OpenRouter AI (Any Cloud LLM)</option>
                                        <option value="ollama">💻 Local AI (Ollama)</option>
                                        <option value="custom">⚙️ Custom OpenAI-Compatible Endpoint</option>
                                        <option value="bedrock">☁️ AWS Bedrock Cloud Model</option>
                                      </select>
                                    </div>

                                    <div style={styles.configField}>
                                      <label style={styles.fieldLabel}>Model Name</label>
                                      <input
                                        type="text"
                                        value={modelName}
                                        onChange={(e) => setModelName(e.target.value)}
                                        style={styles.textInput}
                                        placeholder="e.g. llama3, gpt-4o"
                                      />
                                    </div>

                                    {selectedProvider !== 'bedrock' && (
                                      <div style={styles.configField}>
                                        <label style={styles.fieldLabel}>Endpoint URL</label>
                                        <input
                                          type="text"
                                          value={endpointUrl}
                                          onChange={(e) => setEndpointUrl(e.target.value)}
                                          style={styles.textInput}
                                          placeholder="http://localhost:11434"
                                        />
                                      </div>
                                    )}

                                    {selectedProvider === 'bedrock' && (
                                      <div style={styles.configField}>
                                        <label style={styles.fieldLabel}>AWS Region</label>
                                        <input
                                          type="text"
                                          value={awsRegion}
                                          onChange={(e) => setAwsRegion(e.target.value)}
                                          style={styles.textInput}
                                          placeholder="us-east-1"
                                        />
                                      </div>
                                    )}
                                  </div>

                                  {/* Secure Credentials Keychain Form */}
                                  {selectedProvider !== 'ollama' && (
                                    <div style={styles.credentialsForm}>
                                      <h6 style={styles.credentialsFormTitle}>
                                        🔐 Local OS Keychain Credentials (Will not be saved to cloud)
                                      </h6>
                                      
                                      <div style={styles.configGrid}>
                                        {selectedProvider === 'openrouter' && (
                                          <div style={{ ...styles.configField, gridColumn: '1 / -1' }}>
                                            <label style={styles.fieldLabel}>OpenRouter API Key (sk-or-v1-...)</label>
                                            <input
                                              type="password"
                                              value={apiKey}
                                              onChange={(e) => setApiKey(e.target.value)}
                                              style={styles.textInput}
                                              placeholder="sk-or-v1-..."
                                            />
                                            <span style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                                              Supports any OpenRouter model: Llama 3.3, Claude 3.5 Sonnet, DeepSeek V3, GPT-4o, Gemini 2.0, etc.
                                            </span>
                                          </div>
                                        )}

                                        {selectedProvider === 'custom' && (
                                          <>
                                            <div style={styles.configField}>
                                              <label style={styles.fieldLabel}>API Key</label>
                                              <input
                                                type="password"
                                                value={apiKey}
                                                onChange={(e) => setApiKey(e.target.value)}
                                                style={styles.textInput}
                                                placeholder="sk-..."
                                              />
                                            </div>
                                            <div style={styles.configField}>
                                              <label style={styles.fieldLabel}>API Secret (Optional)</label>
                                              <input
                                                type="password"
                                                value={apiSecret}
                                                onChange={(e) => setApiSecret(e.target.value)}
                                                style={styles.textInput}
                                                placeholder="Secret key or proxy passphrase"
                                              />
                                            </div>
                                          </>
                                        )}

                                        {selectedProvider === 'bedrock' && (
                                          <>
                                            <div style={styles.configField}>
                                              <label style={styles.fieldLabel}>AWS Access Key ID</label>
                                              <input
                                                type="text"
                                                value={awsAccessKey}
                                                onChange={(e) => setAwsAccessKey(e.target.value)}
                                                style={styles.textInput}
                                                placeholder="AKIA..."
                                              />
                                            </div>
                                            <div style={styles.configField}>
                                              <label style={styles.fieldLabel}>AWS Secret Access Key</label>
                                              <input
                                                type="password"
                                                value={awsSecretKey}
                                                onChange={(e) => setAwsSecretKey(e.target.value)}
                                                style={styles.textInput}
                                                placeholder="Secret key"
                                              />
                                            </div>
                                          </>
                                        )}
                                      </div>

                                      <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (selectedProvider === 'openrouter') {
                                              saveLocalSecrets('openrouter', 'api_key', apiKey);
                                            } else if (selectedProvider === 'custom') {
                                              saveLocalSecrets('custom-ai', 'api_key', apiKey);
                                              if (apiSecret) saveLocalSecrets('custom-ai', 'api_secret', apiSecret);
                                            } else if (selectedProvider === 'bedrock') {
                                              saveLocalSecrets('bedrock', 'aws_access_key_id', awsAccessKey);
                                              saveLocalSecrets('bedrock', 'aws_secret_access_key', awsSecretKey);
                                              saveLocalSecrets('bedrock', 'aws_region', awsRegion);
                                            }
                                          }}
                                          style={styles.credentialsSaveBtn}
                                          disabled={savingSecrets}
                                        >
                                          {savingSecrets ? 'Saving...' : 'Save Credentials Locally'}
                                        </button>
                                        {secretsSuccessMsg && (
                                          <span style={styles.successText}>{secretsSuccessMsg}</span>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* Trigger Button & Status */}
                                <div style={{ marginTop: '15px', display: 'flex', alignItems: 'center', gap: '15px', flexWrap: 'wrap' }}>
                                  <button
                                    onClick={() => triggerAnalysis(env._id)}
                                    style={styles.analyzeBtn}
                                    disabled={analysisLoading}
                                  >
                                    {analysisLoading ? 'Analyzing Workspace...' : 'Analyze Repository'}
                                  </button>
                                  
                                  {analysisLoading && (
                                    <div style={styles.analysisPulse}>
                                      <span style={styles.pulseDot}></span>
                                      <span>Local Agent: Cloning branch & deterministic scanning...</span>
                                    </div>
                                  )}
                                </div>

                                {analysisError && (
                                  <div style={styles.alertError}>
                                    ❌ {analysisError}
                                  </div>
                                )}

                                {/* Dashboards Display */}
                                {(analysisFacts || analysisModel) && (
                                  <div style={styles.dashboardGrid}>
                                    
                                    {/* 1. Repository Facts Card */}
                                    {analysisFacts && (
                                      <div style={styles.dashboardCard}>
                                        <div style={styles.dashboardCardHeader}>
                                          <h6 style={styles.dashboardCardTitle}>🔍 Repository Facts</h6>
                                          <span style={styles.detectedBadge}>DETECTED</span>
                                        </div>
                                        <div style={styles.dashboardCardBody}>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Language:</span>
                                            <span style={styles.rowValue}>{analysisFacts.language || 'Unknown'}</span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Package Manager:</span>
                                            <span style={styles.rowValue}>{analysisFacts.packageManager || 'None'}</span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Frameworks:</span>
                                            <span style={styles.rowValue}>
                                              {analysisFacts.frameworks?.length > 0
                                                ? analysisFacts.frameworks.join(', ')
                                                : 'None detected'}
                                            </span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Ports Detected:</span>
                                            <span style={styles.rowValue}>
                                              {analysisFacts.ports?.length > 0
                                                ? analysisFacts.ports.join(', ')
                                                : 'None'}
                                            </span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Database Drivers:</span>
                                            <span style={styles.rowValue}>
                                              {analysisFacts.databaseDependencies?.length > 0
                                                ? analysisFacts.databaseDependencies.join(', ')
                                                : 'None'}
                                            </span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Docker Files:</span>
                                            <span style={styles.rowValue}>
                                              {analysisFacts.docker?.detected
                                                ? `Yes (Dockerfile: ${analysisFacts.docker.dockerfileExists ? 'Yes' : 'No'})`
                                                : 'No'}
                                            </span>
                                          </div>
                                          <div style={styles.dashboardCol}>
                                            <span style={styles.colLabel}>Redacted Environment Keys:</span>
                                            <div style={styles.envKeysList}>
                                              {analysisFacts.environmentVariables?.length > 0 ? (
                                                analysisFacts.environmentVariables.map((k: string) => (
                                                  <span key={k} style={styles.keyTag}>{k}</span>
                                                ))
                                              ) : (
                                                <span style={styles.placeholderDesc}>No environment variable keys detected.</span>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    )}

                                    {/* 2. AI Application Model Card */}
                                    {analysisModel && (
                                      <div style={styles.dashboardCard}>
                                        <div style={styles.dashboardCardHeader}>
                                          <h6 style={styles.dashboardCardTitle}>🤖 AI Application Model</h6>
                                          <span style={styles.inferredBadge}>INFERRED</span>
                                        </div>
                                        <div style={styles.dashboardCardBody}>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>App Type:</span>
                                            <span style={styles.rowValue}>{analysisModel.applicationType?.toUpperCase() || 'UNKNOWN'}</span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Frontend Framework:</span>
                                            <span style={styles.rowValue}>
                                              {analysisModel.frontend?.framework || 'None'} 
                                              {analysisModel.frontend?.buildCommand && ` (${analysisModel.frontend.buildCommand})`}
                                            </span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Backend Runtime:</span>
                                            <span style={styles.rowValue}>
                                              {analysisModel.backend?.runtime || 'None'}
                                              {analysisModel.backend?.framework && ` / ${analysisModel.backend.framework}`}
                                              {analysisModel.backend?.port && ` (Port: ${analysisModel.backend.port})`}
                                            </span>
                                          </div>
                                          <div style={styles.dashboardRow}>
                                            <span style={styles.rowLabel}>Target Database:</span>
                                            <span style={styles.rowValue}>
                                              {analysisModel.database?.required
                                                ? `${analysisModel.database.type?.toUpperCase() || 'Yes'}`
                                                : 'None'}
                                            </span>
                                          </div>
                                                   {analysisModel.database?.evidence?.length > 0 && (
                                            <div style={styles.dashboardCol}>
                                              <span style={styles.colLabel}>Database Evidence:</span>
                                              <ul style={styles.evidenceList}>
                                                {analysisModel.database.evidence.map((ev: string, idx: number) => (
                                                  <li key={idx} style={styles.evidenceItem}>{ev}</li>
                                                ))}
                                              </ul>
                                            </div>
                                          )}

                                          <div style={{ ...styles.dashboardRow, marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #333' }}>
                                            <span style={styles.rowLabel}>AI Inference Confidence:</span>
                                            <span style={{ ...styles.rowValue, color: analysisModel.confidence > 0.8 ? '#4caf50' : '#ff9800', fontWeight: 'bold' }}>
                                              {(analysisModel.confidence * 100).toFixed(0)}%
                                            </span>
                                          </div>

                                          {(analysisModel.unknowns?.length > 0 || analysisModel.conflicts?.length > 0) && (
                                            <div style={styles.dashboardCol}>
                                              <span style={{ ...styles.colLabel, color: '#ff9800' }}>⚠️ Ambiguities / Conflicts:</span>
                                              <ul style={styles.evidenceList}>
                                                {analysisModel.unknowns?.map((u: string, idx: number) => (
                                                  <li key={`u-${idx}`} style={{ ...styles.evidenceItem, color: '#ff9800' }}>Unknown: {u}</li>
                                                ))}
                                                {analysisModel.conflicts?.map((c: string, idx: number) => (
                                                  <li key={`c-${idx}`} style={{ ...styles.evidenceItem, color: '#f44336' }}>Conflict: {c}</li>
                                                ))}
                                              </ul>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    )}

                                  </div>
                                )}

                              </div>
                            )}
                          </div>

                          {/* Infrastructure Planning Section (Phase 6) */}
                          <div style={styles.infraSection}>
                            <h4 style={styles.sectionHeader}>🏗️ AWS Infrastructure Planning (Phase 6)</h4>

                            {infraPlanSuccessMsg && (
                              <div style={styles.alertSuccess}>
                                ✔ {infraPlanSuccessMsg}
                              </div>
                            )}

                            {infraPlanError && (
                              <div style={styles.alertError}>
                                ❌ {infraPlanError}
                              </div>
                            )}

                            {!analysisModel ? (
                              <div style={styles.infraPendingNotice}>
                                <span style={{ fontSize: '20px' }}>💡</span>
                                <div>
                                  <h5 style={{ margin: '0 0 4px', fontSize: '13px', color: '#cbd5e1', fontWeight: 600 }}>
                                    Awaiting Application Analysis
                                  </h5>
                                  <p style={{ margin: 0, fontSize: '12px', color: '#94a3b8', lineHeight: 1.5 }}>
                                    Run the <strong>Analyze Repository</strong> pipeline above to infer application framework, runtime, and database requirements before generating the AWS infrastructure plan.
                                  </p>
                                </div>
                              </div>
                            ) : !infraPlan ? (
                              <div style={styles.generatePlanCard}>
                                <div style={styles.generatePlanContent}>
                                  <div style={styles.planIconWrapper}>⚡</div>
                                  <div>
                                    <h5 style={{ margin: '0 0 6px', fontSize: '15px', color: '#f8fafc', fontWeight: 600 }}>
                                      Ready to Plan AWS Infrastructure
                                    </h5>
                                    <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8', lineHeight: 1.5 }}>
                                      Application topology recognized ({analysisModel.applicationType || 'web'} architecture
                                      {analysisModel.frontend?.framework ? ` with ${analysisModel.frontend.framework} frontend` : ''}
                                      {analysisModel.backend?.runtime ? ` and ${analysisModel.backend.framework || analysisModel.backend.runtime} API` : ''}
                                      {analysisModel.database?.required ? ` backed by ${analysisModel.database.type?.toUpperCase()}` : ''}).
                                      Click below to generate a deterministic AWS infrastructure model with cost intelligence and risk evaluation.
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => generateInfrastructurePlan(env._id)}
                                  style={styles.generatePlanBtn}
                                  disabled={generatingPlan || infraPlanLoading}
                                >
                                  {generatingPlan ? (
                                    <>
                                      <span style={styles.pulseDot}></span> Generating Architecture Model...
                                    </>
                                  ) : (
                                    '⚡ Generate AWS Infrastructure Plan'
                                  )}
                                </button>
                              </div>
                            ) : (
                              <div>
                                {/* Plan Header Meta */}
                                <div style={styles.planHeaderBar}>
                                  <div style={styles.planBadgesGroup}>
                                    <span style={styles.planStatusBadge}>
                                      ● {infraPlan.status.replace('_', ' ').toUpperCase()}
                                    </span>
                                    <span style={styles.planMetaPill}>
                                      TOPOLOGY: {infraPlan.architectureTopology?.type?.toUpperCase()}
                                    </span>
                                    <span style={styles.planMetaPill}>
                                      CLOUD: {infraPlan.targetCloud?.toUpperCase()}
                                    </span>
                                    <span style={styles.planMetaPill}>
                                      VERSION {infraPlan.version}
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => generateInfrastructurePlan(env._id)}
                                    style={styles.regeneratePlanBtn}
                                    disabled={generatingPlan}
                                  >
                                    {generatingPlan ? 'Regenerating...' : '🔄 Regenerate Plan'}
                                  </button>
                                </div>

                                {/* Architecture Topology Summary */}
                                {infraPlan.architectureTopology?.summary && (
                                  <div style={styles.topologySummaryCard}>
                                    <strong style={{ color: '#818cf8', marginRight: '6px' }}>Topology Overview:</strong>
                                    {infraPlan.architectureTopology.summary}
                                  </div>
                                )}

                                {/* Cost Intelligence Summary Card */}
                                <div style={styles.costIntelligenceCard}>
                                  <div>
                                    <span style={styles.colLabel}>Estimated Infrastructure Cost</span>
                                    <div style={{ display: 'flex', alignItems: 'baseline', marginTop: '4px' }}>
                                      <span style={styles.costLargeValue}>
                                        ${infraPlan.estimatedMonthlyCost.min} – ${infraPlan.estimatedMonthlyCost.max}
                                      </span>
                                      <span style={styles.costCurrency}>{infraPlan.estimatedMonthlyCost.currency} / month</span>
                                    </div>
                                    <div style={styles.costSubtitle}>
                                      Covers compute tasks, managed data stores, ingress load balancing, and telemetry.
                                    </div>
                                  </div>

                                  <div style={{ textAlign: 'right' }}>
                                    <span style={styles.colLabel}>Planned Cloud Components</span>
                                    <div style={{ fontSize: '20px', fontWeight: 700, color: '#f8fafc', marginTop: '4px' }}>
                                      {infraPlan.resources.length} AWS Resources
                                    </div>
                                    <div style={styles.costSubtitle}>
                                      Ready for Terraform provisioning in Phase 8
                                    </div>
                                  </div>
                                </div>

                                {/* Category Filters */}
                                <div style={styles.categoryFilterRow}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCategoryFilter('all')}
                                    style={selectedCategoryFilter === 'all' ? { ...styles.categoryFilterBtn, ...styles.activeCategoryFilterBtn } : styles.categoryFilterBtn}
                                  >
                                    All Resources ({infraPlan.resources.length})
                                  </button>
                                  {Array.from(new Set(infraPlan.resources.map((r) => r.category))).map((cat) => {
                                    const count = infraPlan.resources.filter((r) => r.category === cat).length;
                                    return (
                                      <button
                                        key={cat}
                                        type="button"
                                        onClick={() => setSelectedCategoryFilter(cat)}
                                        style={selectedCategoryFilter === cat ? { ...styles.categoryFilterBtn, ...styles.activeCategoryFilterBtn } : styles.categoryFilterBtn}
                                      >
                                        {cat} ({count})
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Resources Grid */}
                                <div style={styles.resourceGrid}>
                                  {infraPlan.resources
                                    .filter((r) => selectedCategoryFilter === 'all' || r.category === selectedCategoryFilter)
                                    .map((res) => {
                                      const isExpanded = expandedResourceId === res.id;
                                      return (
                                        <div key={res.id} style={styles.resourceCard}>
                                          <div
                                            onClick={() => setExpandedResourceId(isExpanded ? null : res.id)}
                                            style={styles.resourceCardHeader}
                                          >
                                            <div style={styles.resourceTitleRow}>
                                              <span style={styles.actionCreateBadge}>+{res.action.toUpperCase()}</span>
                                              <span style={styles.resourceNameText}>
                                                {res.category === 'compute' ? '⚡' : res.category === 'database' ? '🗄️' : res.category === 'storage' ? '📦' : res.category === 'networking' ? '🌐' : res.category === 'cdn' ? '🚀' : res.category === 'security' ? '🔐' : '📊'}{' '}
                                                {res.name}
                                              </span>
                                              <span style={styles.serviceBadge}>{res.service}</span>
                                              <span style={styles.componentBadge}>{res.applicationComponent}</span>
                                            </div>

                                            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                                              <span style={styles.resourceCostText}>
                                                ~${res.estimatedMonthlyCost.min} - ${res.estimatedMonthlyCost.max}/mo
                                              </span>
                                              <span style={{ color: '#64748b', fontSize: '11px' }}>
                                                {isExpanded ? '▲' : '▼'}
                                              </span>
                                            </div>
                                          </div>

                                          {isExpanded && (
                                            <div style={styles.resourceDetailsPanel}>
                                              <div>
                                                <span style={styles.colLabel}>Architectural Rationale</span>
                                                <p style={styles.resourceRationaleText}>{res.rationale}</p>
                                              </div>

                                              {res.configuration && Object.keys(res.configuration).length > 0 && (
                                                <div>
                                                  <span style={styles.colLabel}>Configuration Parameters</span>
                                                  <div style={styles.resourceConfigGrid}>
                                                    {Object.entries(res.configuration).map(([k, v]) => (
                                                      <span key={k} style={styles.configTag}>
                                                        {k}: {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                                                      </span>
                                                    ))}
                                                  </div>
                                                </div>
                                              )}

                                              {res.risks && res.risks.length > 0 && (
                                                <div style={styles.riskCard}>
                                                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#fbbf24', display: 'block', marginBottom: '4px' }}>
                                                    ⚠️ Architecture & Scaling Considerations:
                                                  </span>
                                                  <ul style={{ margin: 0, paddingLeft: '16px' }}>
                                                    {res.risks.map((risk, rIdx) => (
                                                      <li key={rIdx} style={styles.riskItem}>{risk}</li>
                                                    ))}
                                                  </ul>
                                                </div>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                </div>

                                {/* Plan Warnings */}
                                {infraPlan.warnings && infraPlan.warnings.length > 0 && (
                                  <div style={styles.alertWarning}>
                                    <strong>Architecture Notices:</strong>
                                    <ul style={{ margin: '6px 0 0', paddingLeft: '16px' }}>
                                      {infraPlan.warnings.map((w, wIdx) => (
                                        <li key={wIdx}>{w}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {/* Phase 7 Human-in-the-Loop Gateway Teaser */}
                                <div style={styles.phase7TeaserBanner}>
                                  <span style={{ fontSize: '24px' }}>🛡️</span>
                                  <div>
                                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc' }}>
                                      Human-in-the-Loop Gate (Phase 7 Approval Ready)
                                    </div>
                                    <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px', lineHeight: 1.4 }}>
                                      This plan is currently pending human review. In Phase 7 (Approval System), you will be able to lock in or approve this architecture before any Terraform provisioning commences.
                                    </div>
                                  </div>
                                </div>

                              </div>
                            )}
                          </div>

                          <div style={styles.configHeader}>Configuration Variables</div>
                          <div style={styles.configPlaceholder}>
                            No variables configured. (Supported in Phase 12).
                          </div>

                          <div style={styles.configHeader}>Secrets Settings</div>
                          <div style={styles.configPlaceholder}>
                            No secrets configured. (Supported in Phase 12).
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add Custom Environment Form */}
              <div style={styles.addEnvSection}>
                <h3 style={styles.sectionTitle}>Add Environment</h3>
                <form onSubmit={handleCreateEnv} style={styles.addEnvForm}>
                  <input
                    type="text"
                    placeholder="e.g. testing, preview"
                    value={newEnvName}
                    onChange={(e) => setNewEnvName(e.target.value)}
                    style={styles.envInput}
                    disabled={creatingEnv}
                  />
                  <button type="submit" style={styles.envSubmitBtn} disabled={creatingEnv}>
                    {creatingEnv ? 'Adding...' : 'Add'}
                  </button>
                </form>
                {createEnvError && (
                  <p style={styles.addEnvError}>⚠️ {createEnvError}</p>
                )}
              </div>
            </div>
          )}

          {/* GitHub Connection Tab */}
          {activeTab === 'repository' && (
            <div style={styles.githubWorkspace}>
              {loadingGithub ? (
                <div style={styles.loadingContainer}>
                  <div style={styles.spinner}></div>
                  <p>Retrieving GitHub configuration...</p>
                </div>
              ) : githubError ? (
                <div style={styles.errorContainer}>
                  <p style={styles.errorText}>⚠️ {githubError}</p>
                  <button onClick={fetchGithubDetails} style={styles.envSubmitBtn}>
                    Retry Connection
                  </button>
                </div>
              ) : project.githubRepositoryName ? (
                // Project has a linked repository
                <div style={styles.githubCard}>
                  <div style={styles.githubHeader}>
                    <span style={styles.activeLight}></span>
                    <h3 style={styles.githubTitle}>GitHub Integration Active</h3>
                  </div>
                  <p style={styles.githubDesc}>
                    This project is connected to source control. Continuous deployments and static analysis will run against this repository.
                  </p>
                  
                  <div style={styles.githubDetailBox}>
                    <div style={styles.githubDetailRow}>
                      <span style={styles.githubDetailLabel}>Repository:</span>
                      <a 
                        href={project.githubRepositoryUrl || '#'} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        style={styles.githubLink}
                      >
                        {project.githubRepositoryName} ↗
                      </a>
                    </div>
                    <div style={styles.githubDetailRow}>
                      <span style={styles.githubDetailLabel}>Active Branch:</span>
                      <span style={styles.githubDetailValue}>{project.githubDefaultBranch}</span>
                    </div>
                    <div style={styles.githubDetailRow}>
                      <span style={styles.githubDetailLabel}>Repository ID:</span>
                      <span style={styles.githubDetailValue}>{project.githubRepositoryId}</span>
                    </div>
                  </div>

                  <div style={{ marginTop: '18px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('environments');
                        if (project.environments?.length > 0) {
                          setExpandedEnv(project.environments[0]._id);
                        }
                      }}
                      style={styles.goToEnvBtn}
                    >
                      ⚡ Open Environments to Run Analysis & Plan Infrastructure →
                    </button>
                    <button 
                      onClick={handleUnlinkRepository} 
                      style={styles.unlinkBtn}
                      disabled={linkingRepo}
                    >
                      {linkingRepo ? 'Unlinking Repository...' : 'Unlink Repository'}
                    </button>
                  </div>
                </div>
              ) : !isInstalled ? (
                // App is not installed
                <div style={styles.githubPlaceholder}>
                  <span style={styles.tabIcon}>🔗</span>
                  <h3>Connect GitHub Account</h3>
                  <p style={styles.placeholderDesc}>
                    To link a repository, you first need to install the **AI Cloud Engineer** GitHub App on your personal account or organization.
                  </p>
                  <a 
                    href={`https://github.com/apps/${appSlug}/installations/new?state=${projectId}`} 
                    style={styles.installBtn}
                    target="_self"
                  >
                    Install GitHub App
                  </a>
                </div>
              ) : (
                // App is installed, allow linking a repo
                <div style={styles.githubCard}>
                  <div style={styles.githubHeader}>
                    <h3 style={styles.githubTitle}>Select Repository</h3>
                  </div>
                  <p style={styles.githubDesc}>
                    Choose the repository and active branch to link to **{project.name}**.
                  </p>

                  <form onSubmit={handleLinkRepository} style={styles.linkForm}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Repository</label>
                      <select 
                        value={selectedRepoName} 
                        onChange={(e) => setSelectedRepoName(e.target.value)} 
                        style={styles.select}
                        required
                      >
                        <option value="">-- Choose a repository --</option>
                        {repos.map((repo) => (
                          <option key={repo.id} value={repo.name}>
                            {repo.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedRepoName && (
                      <div style={styles.formGroup}>
                        <label style={styles.label}>Deployment Branch</label>
                        {loadingBranches ? (
                          <p style={styles.loadingText}>Fetching branches...</p>
                        ) : (
                          <select 
                            value={selectedBranch} 
                            onChange={(e) => setSelectedBranch(e.target.value)} 
                            style={styles.select}
                            required
                          >
                            <option value="">-- Choose a branch --</option>
                            {branches.map((b) => (
                              <option key={b.name} value={b.name}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                    <div style={styles.actionsRow}>
                      <button 
                        type="submit" 
                        style={selectedRepoName && selectedBranch && !linkingRepo ? styles.envSubmitBtn : styles.disabledLinkBtn}
                        disabled={!selectedRepoName || !selectedBranch || linkingRepo}
                      >
                        {linkingRepo ? 'Linking Repository...' : 'Link Repository'}
                      </button>
                      
                      <button 
                        type="button" 
                        onClick={fetchGithubDetails} 
                        style={styles.refreshBtn}
                      >
                        🔄 Refresh List
                      </button>
                    </div>
                  </form>

                  <div style={styles.grantAccessBox}>
                    <p style={styles.grantAccessText}>
                      Don't see your repository?{' '}
                      <a 
                        href={`https://github.com/apps/${appSlug}/installations/new?state=${projectId}`} 
                        style={styles.grantAccessLink}
                      >
                        Manage GitHub App repository access ↗
                      </a>
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Settings / Danger Zone Tab */}
          {activeTab === 'settings' && (
            <div style={styles.settingsWorkspace}>
              <div style={styles.dangerCard}>
                <h3 style={styles.dangerTitle}>Danger Zone</h3>
                <p style={styles.dangerDesc}>
                  Deleting this project will permanently remove the repository link, all environment variables, secrets, and destroy all provisioned cloud infrastructure.
                </p>
                <button
                  onClick={handleDeleteProject}
                  style={styles.deleteBtn}
                  disabled={deletingProject}
                >
                  {deletingProject ? 'Deleting Project...' : 'Delete Project'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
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
  glowOrb: {
    position: 'absolute',
    width: '600px',
    height: '600px',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(99, 102, 241, 0.06) 0%, rgba(0, 0, 0, 0) 70%)',
    top: '15%',
    right: '10%',
    filter: 'blur(60px)',
    pointerEvents: 'none',
  },
  workspace: {
    maxWidth: '960px',
    margin: '0 auto',
    padding: '48px 24px',
    position: 'relative',
    zIndex: 1,
  },
  breadcrumb: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '14px',
    marginBottom: '32px',
  },
  breadcrumbLink: {
    color: '#94a3b8',
    textDecoration: 'none',
    fontWeight: 500,
  },
  dividerSlash: {
    color: 'rgba(255, 255, 255, 0.15)',
  },
  breadcrumbCurrent: {
    color: '#f1f5f9',
    fontWeight: 500,
  },
  header: {
    marginBottom: '40px',
  },
  title: {
    fontSize: '36px',
    fontWeight: 600,
    margin: 0,
    letterSpacing: '-1px',
    color: '#f8fafc',
  },
  subtitle: {
    fontSize: '15px',
    color: '#94a3b8',
    margin: '10px 0 0',
    lineHeight: '1.5',
  },
  tabsRow: {
    display: 'flex',
    gap: '12px',
    borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
    paddingBottom: '1px',
    marginBottom: '32px',
  },
  tab: {
    backgroundColor: 'transparent',
    border: 'none',
    borderBottom: '2px solid transparent',
    padding: '12px 16px',
    color: '#94a3b8',
    fontSize: '14px',
    fontWeight: 500,
    cursor: 'pointer',
    transition: 'color 0.2s, border-color 0.2s',
  },
  activeTab: {
    color: '#818cf8',
    borderBottom: '2px solid #4f46e5',
  },
  tabContent: {
    minHeight: '300px',
  },
  envWorkspace: {
    display: 'flex',
    flexDirection: 'column',
    gap: '32px',
  },
  envGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  envCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    borderRadius: '12px',
    overflow: 'hidden',
  },
  envCardHeader: {
    padding: '20px 24px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  envInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  envStatusLight: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: '#22c55e',
  },
  envName: {
    fontSize: '16px',
    fontWeight: 600,
    margin: 0,
    color: '#f1f5f9',
  },
  expandChevron: {
    fontSize: '12px',
    color: '#64748b',
  },
  envDetails: {
    padding: '0 24px 24px',
    borderTop: '1px solid rgba(255, 255, 255, 0.03)',
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  detailsRow: {
    display: 'flex',
    gap: '12px',
    padding: '16px 0',
    borderBottom: '1px solid rgba(255, 255, 255, 0.03)',
    fontSize: '13px',
  },
  detailsLabel: {
    color: '#94a3b8',
    fontWeight: 500,
  },
  detailsValue: {
    color: '#4ade80',
    fontWeight: 600,
  },
  configHeader: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#cbd5e1',
    marginTop: '20px',
    marginBottom: '8px',
  },
  configPlaceholder: {
    fontSize: '12px',
    color: '#64748b',
    backgroundColor: '#07080a',
    border: '1px solid rgba(255, 255, 255, 0.04)',
    borderRadius: '6px',
    padding: '12px',
    textAlign: 'center',
  },
  addEnvSection: {
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    borderRadius: '12px',
    padding: '24px',
  },
  sectionTitle: {
    fontSize: '15px',
    fontWeight: 600,
    margin: '0 0 16px',
    color: '#f1f5f9',
  },
  addEnvForm: {
    display: 'flex',
    gap: '12px',
  },
  envInput: {
    flexGrow: 1,
    backgroundColor: '#07080a',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '8px',
    padding: '10px 16px',
    color: '#ffffff',
    fontSize: '14px',
    outline: 'none',
  },
  envSubmitBtn: {
    backgroundColor: '#4f46e5',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  addEnvError: {
    color: '#f87171',
    fontSize: '12px',
    margin: '10px 0 0',
  },
  tabIcon: {
    fontSize: '40px',
    display: 'block',
    marginBottom: '16px',
  },
  githubWorkspace: {
    display: 'flex',
    flexDirection: 'column',
    gap: '24px',
  },
  githubCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    borderRadius: '12px',
    padding: '32px',
  },
  githubPlaceholder: {
    backgroundColor: 'rgba(255, 255, 255, 0.01)',
    border: '1px dashed rgba(255, 255, 255, 0.08)',
    borderRadius: '16px',
    textAlign: 'center',
    padding: '80px 40px',
  },
  placeholderDesc: {
    fontSize: '14px',
    color: '#94a3b8',
    maxWidth: '460px',
    margin: '12px auto 24px',
    lineHeight: '1.6',
  },
  installBtn: {
    display: 'inline-block',
    backgroundColor: '#4f46e5',
    color: '#ffffff',
    textDecoration: 'none',
    borderRadius: '8px',
    padding: '12px 24px',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  githubHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '16px',
  },
  activeLight: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: '#22c55e',
  },
  githubTitle: {
    fontSize: '18px',
    fontWeight: 600,
    margin: 0,
    color: '#f8fafc',
  },
  githubDesc: {
    fontSize: '14px',
    color: '#94a3b8',
    margin: '0 0 24px',
    lineHeight: '1.6',
  },
  githubDetailBox: {
    backgroundColor: '#07080a',
    border: '1px solid rgba(255, 255, 255, 0.04)',
    borderRadius: '8px',
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    marginBottom: '24px',
  },
  githubDetailRow: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '14px',
  },
  githubDetailLabel: {
    color: '#64748b',
    fontWeight: 500,
  },
  githubDetailValue: {
    color: '#f1f5f9',
    fontWeight: 500,
  },
  githubLink: {
    color: '#818cf8',
    textDecoration: 'none',
    fontWeight: 600,
  },
  unlinkBtn: {
    backgroundColor: 'transparent',
    border: '1px solid rgba(239, 68, 68, 0.3)',
    color: '#f87171',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s, border-color 0.2s',
  },
  linkForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  label: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#cbd5e1',
  },
  select: {
    backgroundColor: '#07080a',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '8px',
    padding: '10px 16px',
    color: '#ffffff',
    fontSize: '14px',
    outline: 'none',
  },
  loadingText: {
    fontSize: '13px',
    color: '#64748b',
    margin: 0,
  },
  actionsRow: {
    display: 'flex',
    gap: '12px',
    alignItems: 'center',
    marginTop: '10px',
  },
  disabledLinkBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    color: '#64748b',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'not-allowed',
  },
  refreshBtn: {
    backgroundColor: 'transparent',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    color: '#94a3b8',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '13px',
    fontWeight: 500,
    cursor: 'pointer',
  },
  grantAccessBox: {
    marginTop: '24px',
    paddingTop: '16px',
    borderTop: '1px solid rgba(255, 255, 255, 0.03)',
  },
  grantAccessText: {
    fontSize: '12px',
    color: '#64748b',
    margin: 0,
  },
  grantAccessLink: {
    color: '#818cf8',
    textDecoration: 'none',
  },
  settingsWorkspace: {
    display: 'flex',
    flexDirection: 'column',
  },
  dangerCard: {
    border: '1px solid rgba(239, 68, 68, 0.2)',
    backgroundColor: 'rgba(239, 68, 68, 0.02)',
    borderRadius: '12px',
    padding: '32px',
  },
  dangerTitle: {
    fontSize: '16px',
    fontWeight: 600,
    color: '#f87171',
    margin: '0 0 12px',
  },
  dangerDesc: {
    fontSize: '14px',
    color: '#94a3b8',
    margin: '0 0 24px',
    lineHeight: '1.6',
  },
  deleteBtn: {
    backgroundColor: '#dc2626',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  loadingContainer: {
    height: '70vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '16px',
    color: '#94a3b8',
    fontFamily: '"Outfit", sans-serif',
  },
  spinner: {
    width: '32px',
    height: '32px',
    border: '3px solid rgba(99, 102, 241, 0.15)',
    borderTop: '3px solid #818cf8',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  errorContainer: {
    height: '60vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '20px',
    fontFamily: '"Outfit", sans-serif',
  },
  errorText: {
    color: '#f87171',
    fontSize: '15px',
  },
  backBtn: {
    color: '#818cf8',
    textDecoration: 'none',
    fontWeight: 600,
    fontSize: '14px',
  },
  analysisSection: {
    marginTop: '25px',
    paddingTop: '20px',
    borderTop: '1px solid rgba(255, 255, 255, 0.08)',
  },
  sectionHeader: {
    fontSize: '15px',
    fontWeight: 600,
    color: '#f8fafc',
    marginBottom: '15px',
    letterSpacing: '0.03em',
  },
  alertWarning: {
    backgroundColor: 'rgba(234, 179, 8, 0.1)',
    border: '1px solid rgba(234, 179, 8, 0.25)',
    borderRadius: '8px',
    padding: '12px 16px',
    color: '#fef08a',
    fontSize: '13px',
    lineHeight: '1.5',
    marginBottom: '15px',
  },
  alertError: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.25)',
    borderRadius: '8px',
    padding: '12px 16px',
    color: '#fca5a5',
    fontSize: '13px',
    lineHeight: '1.5',
    marginTop: '15px',
  },
  analysisConfigPanel: {
    backgroundColor: '#12141a',
    border: '1px solid rgba(255, 255, 255, 0.06)',
    borderRadius: '10px',
    padding: '16px',
    marginBottom: '15px',
  },
  configTitle: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#94a3b8',
    marginBottom: '12px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  configGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '12px',
  },
  configField: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  fieldLabel: {
    fontSize: '11px',
    fontWeight: 600,
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  selectInput: {
    backgroundColor: '#0a0b0d',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '6px',
    padding: '8px 12px',
    color: '#ffffff',
    fontSize: '13px',
    fontFamily: 'inherit',
    outline: 'none',
    cursor: 'pointer',
  },
  textInput: {
    backgroundColor: '#0a0b0d',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '6px',
    padding: '8px 12px',
    color: '#ffffff',
    fontSize: '13px',
    fontFamily: 'inherit',
    outline: 'none',
  },
  credentialsForm: {
    marginTop: '16px',
    paddingTop: '16px',
    borderTop: '1px solid rgba(255, 255, 255, 0.06)',
  },
  credentialsFormTitle: {
    fontSize: '12px',
    fontWeight: 600,
    color: '#cbd5e1',
    marginBottom: '10px',
  },
  credentialsSaveBtn: {
    backgroundColor: '#1e293b',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '6px',
    color: '#ffffff',
    padding: '6px 12px',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  successText: {
    color: '#4caf50',
    fontSize: '12px',
    marginLeft: '10px',
  },
  analyzeBtn: {
    backgroundColor: '#6366f1',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  analysisPulse: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    color: '#94a3b8',
    fontSize: '12px',
  },
  pulseDot: {
    width: '8px',
    height: '8px',
    backgroundColor: '#6366f1',
    borderRadius: '50%',
    display: 'inline-block',
  },
  dashboardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
    gap: '15px',
    marginTop: '20px',
  },
  dashboardCard: {
    backgroundColor: '#12141a',
    border: '1px solid rgba(255, 255, 255, 0.06)',
    borderRadius: '10px',
    padding: '16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  dashboardCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: '8px',
    borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
  },
  dashboardCardTitle: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#cbd5e1',
    margin: 0,
  },
  detectedBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    color: '#10b981',
    border: '1px solid rgba(16, 185, 129, 0.2)',
    fontSize: '10px',
    fontWeight: 700,
    borderRadius: '4px',
    padding: '2px 6px',
    letterSpacing: '0.05em',
  },
  inferredBadge: {
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    color: '#3b82f6',
    border: '1px solid rgba(59, 130, 246, 0.2)',
    fontSize: '10px',
    fontWeight: 700,
    borderRadius: '4px',
    padding: '2px 6px',
    letterSpacing: '0.05em',
  },
  dashboardCardBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  dashboardRow: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '12px',
    lineHeight: '1.5',
  },
  rowLabel: {
    color: '#64748b',
    fontWeight: 500,
  },
  rowValue: {
    color: '#f8fafc',
    fontWeight: 600,
  },
  dashboardCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    marginTop: '6px',
  },
  colLabel: {
    fontSize: '11px',
    fontWeight: 600,
    color: '#64748b',
    textTransform: 'uppercase',
  },
  envKeysList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
  },
  keyTag: {
    backgroundColor: '#0a0b0d',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    color: '#94a3b8',
    borderRadius: '4px',
    padding: '2px 6px',
    fontSize: '10px',
    fontFamily: 'monospace',
  },
  evidenceList: {
    margin: 0,
    paddingLeft: '16px',
  },
  evidenceItem: {
    fontSize: '11px',
    color: '#94a3b8',
    lineHeight: '1.4',
  },
  // Phase 6 Infrastructure Planning Styles
  infraSection: {
    marginTop: '32px',
    paddingTop: '24px',
    borderTop: '1px solid rgba(255, 255, 255, 0.08)',
  },
  infraPendingNotice: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    backgroundColor: 'rgba(99, 102, 241, 0.05)',
    border: '1px solid rgba(99, 102, 241, 0.2)',
    borderRadius: '10px',
    padding: '16px',
    marginTop: '12px',
  },
  generatePlanCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    backgroundColor: '#12141a',
    border: '1px solid rgba(99, 102, 241, 0.25)',
    borderRadius: '12px',
    padding: '20px',
    marginTop: '15px',
    background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(18, 20, 26, 0.8) 100%)',
  },
  generatePlanContent: {
    display: 'flex',
    gap: '16px',
    alignItems: 'flex-start',
  },
  planIconWrapper: {
    fontSize: '24px',
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    borderRadius: '10px',
    padding: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  generatePlanBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#6366f1',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '12px 24px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.2s',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  planHeaderBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
    marginBottom: '16px',
    marginTop: '15px',
  },
  planBadgesGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  planStatusBadge: {
    backgroundColor: 'rgba(234, 179, 8, 0.15)',
    color: '#fbbf24',
    border: '1px solid rgba(234, 179, 8, 0.3)',
    borderRadius: '6px',
    padding: '4px 8px',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.04em',
  },
  planMetaPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    color: '#94a3b8',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '6px',
    padding: '4px 8px',
    fontSize: '11px',
    fontWeight: 600,
  },
  regeneratePlanBtn: {
    backgroundColor: 'transparent',
    color: '#818cf8',
    border: '1px solid rgba(99, 102, 241, 0.3)',
    borderRadius: '6px',
    padding: '6px 14px',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  topologySummaryCard: {
    backgroundColor: '#12141a',
    border: '1px solid rgba(255, 255, 255, 0.06)',
    borderRadius: '10px',
    padding: '14px 18px',
    marginBottom: '16px',
    fontSize: '13px',
    lineHeight: '1.6',
    color: '#cbd5e1',
  },
  costIntelligenceCard: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '16px',
    backgroundColor: '#101319',
    border: '1px solid rgba(16, 185, 129, 0.25)',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '20px',
    background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.06) 0%, rgba(16, 19, 25, 0.9) 100%)',
  },
  costLargeValue: {
    fontSize: '26px',
    fontWeight: 700,
    color: '#10b981',
    letterSpacing: '-0.5px',
  },
  costCurrency: {
    fontSize: '14px',
    color: '#94a3b8',
    fontWeight: 500,
    marginLeft: '6px',
  },
  costSubtitle: {
    fontSize: '12px',
    color: '#64748b',
    marginTop: '4px',
  },
  categoryFilterRow: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap',
    marginBottom: '16px',
  },
  categoryFilterBtn: {
    backgroundColor: '#0e1015',
    color: '#94a3b8',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '6px',
    padding: '6px 12px',
    fontSize: '12px',
    fontWeight: 500,
    cursor: 'pointer',
    transition: 'all 0.15s',
    textTransform: 'capitalize',
  },
  activeCategoryFilterBtn: {
    backgroundColor: '#1e2230',
    color: '#818cf8',
    borderColor: '#6366f1',
    fontWeight: 600,
  },
  resourceGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    marginBottom: '24px',
  },
  resourceCard: {
    backgroundColor: '#12141a',
    border: '1px solid rgba(255, 255, 255, 0.06)',
    borderRadius: '10px',
    overflow: 'hidden',
    transition: 'border-color 0.2s',
  },
  resourceCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '14px 18px',
    cursor: 'pointer',
    userSelect: 'none',
  },
  resourceTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
  },
  actionCreateBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    color: '#10b981',
    fontSize: '10px',
    fontWeight: 700,
    borderRadius: '4px',
    padding: '2px 6px',
    letterSpacing: '0.04em',
  },
  resourceNameText: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#f8fafc',
  },
  serviceBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    color: '#cbd5e1',
    borderRadius: '4px',
    padding: '2px 6px',
    fontSize: '11px',
    fontFamily: 'monospace',
  },
  componentBadge: {
    backgroundColor: 'rgba(99, 102, 241, 0.12)',
    color: '#818cf8',
    borderRadius: '4px',
    padding: '2px 6px',
    fontSize: '10px',
    fontWeight: 600,
    textTransform: 'uppercase',
  },
  resourceCostText: {
    fontSize: '12px',
    fontWeight: 600,
    color: '#34d399',
  },
  resourceDetailsPanel: {
    padding: '16px 18px',
    borderTop: '1px solid rgba(255, 255, 255, 0.06)',
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  resourceRationaleText: {
    fontSize: '12px',
    lineHeight: '1.6',
    color: '#94a3b8',
    margin: 0,
  },
  resourceConfigGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  configTag: {
    backgroundColor: '#0a0b0d',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '4px',
    padding: '4px 8px',
    fontSize: '11px',
    color: '#cbd5e1',
    fontFamily: 'monospace',
  },
  riskCard: {
    backgroundColor: 'rgba(234, 179, 8, 0.08)',
    border: '1px solid rgba(234, 179, 8, 0.2)',
    borderRadius: '6px',
    padding: '10px 14px',
  },
  riskItem: {
    fontSize: '11px',
    color: '#fef08a',
    lineHeight: '1.5',
  },
  alertSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    border: '1px solid rgba(16, 185, 129, 0.25)',
    borderRadius: '8px',
    padding: '12px 16px',
    color: '#6ee7b7',
    fontSize: '13px',
    lineHeight: '1.5',
    marginBottom: '15px',
  },
  phase7TeaserBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    backgroundColor: 'rgba(99, 102, 241, 0.08)',
    border: '1px dashed rgba(99, 102, 241, 0.35)',
    borderRadius: '10px',
    padding: '16px 20px',
    marginTop: '16px',
  },
  goToEnvBtn: {
    backgroundColor: '#4f46e5',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    padding: '8px 16px',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
};

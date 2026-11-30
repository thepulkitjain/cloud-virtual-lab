import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LoginPage } from '../pages/public/LoginPage';
import * as AuthContextModule from '../contexts/AuthContext';
import * as ToastContextModule from '../contexts/ToastContext';

describe('LoginPage Component', () => {
  const mockLogin = vi.fn();
  const mockSuccessToast = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      login: mockLogin,
      register: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.spyOn(ToastContextModule, 'useToast').mockReturnValue({
      success: mockSuccessToast,
      error: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
    } as any);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('does not expose hardcoded demo or admin credentials when DEV is false and demo flag is unset', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_ENABLE_DEMO_CREDENTIALS', 'false');

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.queryByText('Admin@Lab2026!')).not.toBeInTheDocument();
    expect(screen.queryByText('Student@Lab2026!')).not.toBeInTheDocument();
    expect(screen.queryByText('Auto-fill')).not.toBeInTheDocument();
  });

  it('shows demo credentials helper only when explicitly enabled', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_ENABLE_DEMO_CREDENTIALS', 'true');

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Admin@Lab2026!')).toBeInTheDocument();
    expect(screen.getByText('Student@Lab2026!')).toBeInTheDocument();
  });

  it('submits entered credentials to login()', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_ENABLE_DEMO_CREDENTIALS', 'false');
    mockLogin.mockResolvedValueOnce({
      id: 'a-1',
      firstName: 'System',
      lastName: 'Administrator',
      email: 'admin@virtuallab.edu',
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('student@virtuallab.edu'), {
      target: { value: 'admin@virtuallab.edu' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••••••'), {
      target: { value: 'StrongAdminPassword123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in to platform/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: 'admin@virtuallab.edu',
        password: 'StrongAdminPassword123!',
      });
    });
  });
});

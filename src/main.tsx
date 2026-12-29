import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './styles.css';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class VoiceStudioErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : '예기치 않은 화면 오류가 발생했습니다.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[VoiceStudio] Uncaught render error:', error, info.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="h-full w-full flex items-center justify-center p-4">
        <div
          role="alert"
          className="kora-glass-card w-full max-w-md rounded-2xl p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <h1 className="text-[16px] font-bold text-[var(--kora-text)]">
              보이스 스튜디오 화면을 표시하지 못했습니다
            </h1>
            <p className="text-[13px] text-[var(--kora-text-secondary)] leading-relaxed">
              일시적인 상태 충돌이 발생했습니다. 다시 시도하거나 화면을 새로고침해 주세요.
            </p>
            {this.state.errorMessage && (
              <p className="text-[12px] text-[var(--kora-text-muted)] break-words pt-1">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="kora-btn-glass min-h-[44px] px-3.5 rounded-xl text-[13px] font-semibold whitespace-nowrap"
            >
              다시 시도
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="kora-btn-primary min-h-[44px] px-3.5 rounded-xl text-[13px] font-semibold whitespace-nowrap"
            >
              새로고침
            </button>
          </div>
        </div>
      </div>
    );
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <VoiceStudioErrorBoundary>
      <App />
    </VoiceStudioErrorBoundary>
  </React.StrictMode>
);

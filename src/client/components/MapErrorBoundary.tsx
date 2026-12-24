import { Component, type ReactNode } from 'react';

/** Keeps the rest of the app (search, filters, results) working if the map itself fails. */
export class MapErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('The map failed to load:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="map map--failed" role="alert">
        <div className="map-failed">
          <p className="map-failed__title">The map couldn't load</p>
          <p>Your search and the results list still work.</p>
          <button type="button" className="btn-primary" onClick={() => location.reload()}>
            Reload the map
          </button>
        </div>
      </div>
    );
  }
}

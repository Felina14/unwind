import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import '@atlaskit/css-reset';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';
import '@fontsource/geist-sans/800.css';
import '@fontsource/geist-mono/500.css';
import './styles.css';
import App from './App.jsx';

// Jira injects its theme (light or dark, as design-token CSS variables) once theming is enabled, and keeps it in
// step when the user switches. Render either way: the stylesheet has light fallbacks.
const mount = () => createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
view.theme.enable().catch(() => {}).finally(mount);

import React, { useEffect, useRef } from 'react';
import Editor from '@monaco-editor/react';

const ZERO_AUTOCOMPLETE_OPTIONS = {
  quickSuggestions: false,
  suggestOnTriggerCharacters: false,
  wordBasedSuggestions: 'off',
  parameterHints: { enabled: false },
  inlineSuggest: { enabled: false },
  tabCompletion: 'off',
  snippetSuggestions: 'none',
  acceptSuggestionOnCommitCharacter: false,
  acceptSuggestionOnEnter: 'off',
  hover: { enabled: false },
  codeLens: false,
  suggest: {
    showMethods: false,
    showFunctions: false,
    showConstructors: false,
    showFields: false,
    showVariables: false,
    showClasses: false,
    showStructs: false,
    showInterfaces: false,
    showModules: false,
    showProperties: false,
    showKeywords: false,
    showWords: false,
    showSnippets: false,
  },
  minimap: { enabled: false },
  fontSize: 13.5,
  lineHeight: 22,
  fontLigatures: true,
  fontFamily: '"Geist Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  scrollBeyondLastLine: false,
  automaticLayout: true,
  tabSize: 4,
  insertSpaces: true,
  padding: { top: 16, bottom: 16 },
  renderLineHighlight: 'all',
  cursorBlinking: 'smooth',
  smoothScrolling: true,
  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
};

function registerEditorialThemes(monaco) {
  monaco.editor.defineTheme('streamdrill-paper', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '8C8B82', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'B45309', fontStyle: 'bold' },
      { token: 'type', foreground: '0369A1' },
      { token: 'type.identifier', foreground: '0369A1' },
      { token: 'string', foreground: '15803D' },
      { token: 'number', foreground: '6D28D9' },
      { token: 'delimiter', foreground: '73736C' },
      { token: 'operator', foreground: '2563EB' },
      { token: 'identifier', foreground: '1A1A1A' },
    ],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.foreground': '#1A1A1A',
      'editor.lineHighlightBackground': '#F7F7F5',
      'editor.lineHighlightBorder': '#ECEAE2',
      'editorLineNumber.foreground': '#A6A59C',
      'editorLineNumber.activeForeground': '#1A1A1A',
      'editorCursor.foreground': '#1A1A1A',
      'editor.selectionBackground': '#2563EB24',
      'editor.inactiveSelectionBackground': '#2563EB14',
      'editorIndentGuide.background1': '#ECEAE2',
      'editorIndentGuide.activeBackground1': '#D4D2C8',
      'editorGutter.background': '#FFFFFF',
    },
  });

  monaco.editor.defineTheme('streamdrill-ink', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6E6E66', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'F59E0B', fontStyle: 'bold' },
      { token: 'type', foreground: '38BDF8' },
      { token: 'type.identifier', foreground: '38BDF8' },
      { token: 'string', foreground: '4ADE80' },
      { token: 'number', foreground: 'A78BFA' },
      { token: 'delimiter', foreground: '8C8C84' },
      { token: 'operator', foreground: '60A5FA' },
      { token: 'identifier', foreground: 'F4F4F0' },
    ],
    colors: {
      'editor.background': '#111110',
      'editor.foreground': '#F4F4F0',
      'editor.lineHighlightBackground': '#191917',
      'editor.lineHighlightBorder': '#242421',
      'editorLineNumber.foreground': '#595952',
      'editorLineNumber.activeForeground': '#D6D6CE',
      'editorCursor.foreground': '#F4F4F0',
      'editor.selectionBackground': '#60A5FA30',
      'editor.inactiveSelectionBackground': '#60A5FA1A',
      'editorIndentGuide.background1': '#22221F',
      'editorIndentGuide.activeBackground1': '#3A3A35',
      'editorGutter.background': '#111110',
    },
  });
}

export default function CodeEditor({ value, onChange, onRun, onSubmit, themeMode = 'light' }) {
  const onRunRef = useRef(onRun);
  const onSubmitRef = useRef(onSubmit);
  const monacoRef = useRef(null);

  const editorTheme = themeMode === 'dark' ? 'streamdrill-ink' : 'streamdrill-paper';

  useEffect(() => {
    onRunRef.current = onRun;
  }, [onRun]);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    if (monacoRef.current) {
      monacoRef.current.editor.setTheme(editorTheme);
    }
  }, [editorTheme]);

  function handleBeforeMount(monaco) {
    registerEditorialThemes(monaco);
  }

  function handleEditorDidMount(editor, monaco) {
    monacoRef.current = monaco;
    monaco.editor.setTheme(editorTheme);

    // Strictly override/unbind Ctrl+Space (and Cmd+Space) so zero suggestions can be invoked
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Space, () => {});
    editor.addCommand(monaco.KeyMod.WinCtrl | monaco.KeyCode.Space, () => {});
    editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.Escape, () => {});

    // Run Code shortcut: Ctrl+Enter (or Cmd+Enter)
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunRef.current?.();
    });

    // Submit Solution shortcut: Ctrl+Shift+Enter (or Cmd+Shift+Enter)
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      () => {
        onSubmitRef.current?.();
      }
    );
  }

  return (
    <div className="h-full w-full overflow-hidden bg-[var(--bg-surface)]">
      <Editor
        height="100%"
        defaultLanguage="java"
        language="java"
        theme={editorTheme}
        value={value}
        onChange={(val) => onChange(val ?? '')}
        beforeMount={handleBeforeMount}
        onMount={handleEditorDidMount}
        options={ZERO_AUTOCOMPLETE_OPTIONS}
        loading={
          <div className="flex h-full items-center justify-center bg-[var(--bg-surface)] font-mono text-xs text-[var(--ink-muted)]">
            Loading Java editor...
          </div>
        }
      />
    </div>
  );
}

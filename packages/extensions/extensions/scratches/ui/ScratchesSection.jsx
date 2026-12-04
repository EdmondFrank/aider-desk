(props) => {
  const { useState, useEffect, useCallback, useMemo, useRef } = React;
  const { Tooltip, Button } = props.ui;
  const { data, executeExtensionAction, openFileInEditor } = props;
  const scratches = data?.scratches ?? [];
  const languages = data?.languages ?? [];
  const FiPlus = props.icons.Fi.FiPlus;
  const FiFileText = props.icons.Fi.FiFileText;
  const FiTrash2 = props.icons.Fi.FiTrash2;
  const FiSearch = props.icons.Fi.FiSearch;

  const [selectorOpen, setSelectorOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const confirmTimerRef = useRef(null);
  const inputRef = useRef(null);

  const openSelector = useCallback(() => {
    setQuery('');
    setHighlighted(0);
    setSelectorOpen(true);
  }, []);

  const closeSelector = useCallback(() => {
    setSelectorOpen(false);
    setQuery('');
  }, []);

  const handleCreate = useCallback(
    async (ext) => {
      closeSelector();
      setBusy(true);
      try {
        const result = await executeExtensionAction('create', ext);
        if (result?.path && openFileInEditor) {
          openFileInEditor(result.path);
        }
      } finally {
        setBusy(false);
      }
    },
    [executeExtensionAction, openFileInEditor, closeSelector],
  );

  const handleOpen = useCallback(
    (file) => {
      if (openFileInEditor) {
        openFileInEditor(file.path);
      }
    },
    [openFileInEditor],
  );

  const handleDelete = useCallback(
    async (file) => {
      if (confirmDelete !== file.path) {
        setConfirmDelete(file.path);
        if (confirmTimerRef.current) {
          clearTimeout(confirmTimerRef.current);
        }
        confirmTimerRef.current = setTimeout(() => setConfirmDelete(null), 3000);
        return;
      }
      if (confirmTimerRef.current) {
        clearTimeout(confirmTimerRef.current);
      }
      setConfirmDelete(null);
      await executeExtensionAction('delete', file.path);
    },
    [executeExtensionAction, confirmDelete],
  );

  const filteredLanguages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return languages;
    }
    return languages.filter((lang) => lang.label.toLowerCase().includes(q) || lang.ext.includes(q));
  }, [languages, query]);

  useEffect(() => {
    if (highlighted >= filteredLanguages.length) {
      setHighlighted(Math.max(0, filteredLanguages.length - 1));
    }
  }, [filteredLanguages, highlighted]);

  useEffect(() => {
    if (selectorOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [selectorOpen]);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) {
        clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  const openSelectorRef = useRef(openSelector);
  openSelectorRef.current = openSelector;

  useEffect(() => {
    const handler = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.altKey && event.code === 'Insert') {
        event.preventDefault();
        openSelectorRef.current();
      }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, []);

  const isToday = useCallback((ms) => {
    const date = new Date(ms);
    const now = new Date();
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  }, []);

  const formatTime = useCallback(
    (ms) => {
      const date = new Date(ms);
      if (isToday(ms)) {
        return date.toLocaleTimeString();
      }
      const month = date.toLocaleDateString(undefined, { month: 'short' });
      const day = date.getDate();
      const year = date.getFullYear();
      return year === new Date().getFullYear() ? `${month} ${day}` : `${month} ${day}, ${year}`;
    },
    [isToday],
  );

  const handleSelectorKeyDown = useCallback(
    (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSelector();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setHighlighted((prev) => Math.min(prev + 1, filteredLanguages.length - 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlighted((prev) => Math.max(prev - 1, 0));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const lang = filteredLanguages[highlighted];
        if (lang) {
          handleCreate(lang.ext);
        }
      }
    },
    [filteredLanguages, highlighted, handleCreate, closeSelector],
  );

  return (
    <div className="flex flex-col w-full">
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-bg-tertiary scrollbar-track-bg-primary-light scrollbar-rounded">
        {scratches.length === 0 ? (
          <p className="text-2xs text-text-muted opacity-70 py-1 text-center">No scratch files yet</p>
        ) : (
          scratches.map((file) => (
            <div key={file.path} className="flex items-center w-full px-1 h-5 group">
              <div className="flex items-center flex-grow min-w-0 gap-1">
                <FiFileText className="w-3 h-3 flex-shrink-0 text-text-muted" />
                <Tooltip content={file.path} delayDuration={1000}>
                  <span
                    className="select-none text-2xs overflow-hidden whitespace-nowrap overflow-ellipsis text-text-primary cursor-pointer hover:text-text-tertiary"
                    onClick={() => handleOpen(file)}
                  >
                    {file.name}
                  </span>
                </Tooltip>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <span className="text-3xs text-text-muted">{formatTime(file.updatedAt)}</span>
                <Tooltip content={confirmDelete === file.path ? 'Click again to delete' : 'Delete scratch file'}>
                  <button
                    className={
                      'p-0.5 rounded ' + (confirmDelete === file.path ? 'text-error' : 'text-text-muted opacity-0 group-hover:opacity-100 hover:text-error')
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDelete(file);
                    }}
                  >
                    <FiTrash2 className="w-3 h-3" />
                  </button>
                </Tooltip>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="sticky bottom-0 -mb-1 pt-2 pb-1 flex justify-center">
        <Tooltip content="Ctrl+Shift+Alt+Insert">
          <Button
            variant="contained"
            color="primary"
            size="xs"
            onClick={openSelector}
          >
            <FiPlus className="w-3 h-3" />
            Add scratch file
          </Button>
        </Tooltip>
      </div>

      {selectorOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70" onClick={closeSelector}>
          <div
            className="w-80 max-w-[90vw] rounded-lg border border-border-default bg-bg-secondary shadow-xl overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border-default">
              <FiSearch className="w-4 h-4 text-text-muted" />
              <input
                ref={inputRef}
                className="flex-1 text-sm bg-transparent text-text-primary outline-none min-w-0"
                placeholder="Search language..."
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setHighlighted(0);
                }}
                onKeyDown={handleSelectorKeyDown}
              />
            </div>
            <div className="max-h-64 overflow-y-auto scrollbar-thin scrollbar-thumb-bg-tertiary scrollbar-track-bg-primary-light scrollbar-rounded py-1">
              {filteredLanguages.length === 0 ? (
                <p className="px-3 py-2 text-3xs text-text-muted opacity-70">No matching language</p>
              ) : (
                filteredLanguages.map((lang, index) => (
                  <div
                    key={lang.ext}
                    className={
                      'flex items-center gap-2 px-3 py-1.5 text-xs text-text-primary cursor-pointer text-left ' +
                      (index === highlighted ? 'bg-bg-tertiary' : 'hover:bg-bg-tertiary')
                    }
                    onMouseEnter={() => setHighlighted(index)}
                    onClick={() => handleCreate(lang.ext)}
                  >
                    <span className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="flex-1 truncate">{lang.label}</span>
                    <span className="text-3xs text-text-muted font-mono uppercase">.{lang.ext}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {busy && <p className="text-2xs text-text-muted opacity-70">Creating scratch file...</p>}
    </div>
  );
}

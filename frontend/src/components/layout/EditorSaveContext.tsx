import { createContext, useContext, useRef, useCallback } from 'react';

type SaveFn = () => Promise<void>;

interface EditorSaveContextValue {
  registerSave: (fn: SaveFn) => void;
  requestSave: () => Promise<void>;
}

const EditorSaveContext = createContext<EditorSaveContextValue>({
  registerSave: () => {},
  requestSave: async () => {},
});

export const useEditorSave = () => useContext(EditorSaveContext);

export const EditorSaveProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const saveFnRef = useRef<SaveFn | null>(null);

  const registerSave = useCallback((fn: SaveFn) => {
    saveFnRef.current = fn;
  }, []);

  const requestSave = useCallback(async () => {
    if (saveFnRef.current) {
      await saveFnRef.current();
    }
  }, []);

  return (
    <EditorSaveContext.Provider value={{ registerSave, requestSave }}>
      {children}
    </EditorSaveContext.Provider>
  );
};

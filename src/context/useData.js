import { createContext, useContext } from 'react';

export const DataContext = createContext({
    projects: [],
    applicants: [],
    loading: true,
    error: null,
    refreshData: () => Promise.resolve()
});

export const useData = () => useContext(DataContext);

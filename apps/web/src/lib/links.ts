/**
 * Where this build's source and docs live. The app is AGPL-3.0: every page served to a user must
 * offer the corresponding source (section 13), so the sidebar links SOURCE_URL. A fork that changes
 * the code points these at its own repository.
 */
export const SOURCE_URL = 'https://github.com/LucasSOUCHET/immich-bookbinder';

export const docUrl = (file: string): string => `${SOURCE_URL}/blob/main/docs/${file}`;

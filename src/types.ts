export interface AniListSyncSettings {
    animeNoteFolder: string;
    accessToken: string;
    userId: string;
    listStatuses: MediaListStatus[];
    includeAdult: boolean;
    maxTags: number;
    lastSync: string;
    lastSyncResult: SyncResult;
}

export interface SyncResult {
    new: number;
    updated: number;
    skipped: number;
    failed: number;
}


export enum MediaListStatus {
    CURRENT = "CURRENT",
    PLANNING = "PLANNING",
    COMPLETED = "COMPLETED",
    DROPPED = "DROPPED",
    PAUSED = "PAUSED",
    REPEATING = "REPEATING" // Not in prompt, but part of AniList API
}

export interface AniListFrontmatter {
    anilist_id: number;
    title_romaji: string;
    title_english: string | null;
    title_native: string | null;
    format: string | null;
    status: string | null;
    episodes: number | null;
    duration: number | null;
    season: string | null;
    season_year: number | null;
    genres: string[];
    tags: string[];
    studios: string[];
    source: string | null;
    average_score: number | null;
    popularity: number | null;
    favourites: number | null;
    start_date: string | null;
    end_date: string | null;
    cover_image: string | null;
    banner_image: string | null;
    updated_at: string;
}

// Simplified types for AniList GraphQL response
export interface FuzzyDate {
    year: number | null;
    month: number | null;
    day: number | null;
}

export interface MediaTitle {
    romaji: string;
    english: string | null;
    native: string | null;
}

export interface MediaTag {
    name: string;
    rank: number;
}

export interface MediaStudio {
    node: {
        name: string;
    };
}

export interface CoverImage {
    extraLarge: string;
}

export interface AniListMedia {
    id: number;
    title: MediaTitle;
    format: string | null;
    status: string | null;
    description: string | null;
    startDate: FuzzyDate;
    endDate: FuzzyDate;
    season: string | null;
    seasonYear: number | null;
    episodes: number | null;
    duration: number | null;
    countryOfOrigin: string;
    source: string | null;
    coverImage: CoverImage;
    bannerImage: string | null;
    genres: string[];
    tags: MediaTag[];
    averageScore: number | null;
    popularity: number | null;
    favourites: number | null;
    studios: {
        edges: MediaStudio[];
    };
    isAdult: boolean;
}

export interface MediaList {
    media: AniListMedia;
}

export interface User {
    id: number;
    name: string;
}
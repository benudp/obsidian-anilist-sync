
import { requestUrl, RequestUrlParam } from 'obsidian';
import { AniListMedia, MediaList, MediaListStatus, User } from './types';

const ANILIST_API_URL = 'https://graphql.anilist.co';

const USER_ANIME_LIST_QUERY = `
query ($userId: Int, $status_in: [MediaListStatus]) {
  MediaListCollection(userId: $userId, type: ANIME, status_in: $status_in, sort: MEDIA_ID) {
    lists {
      entries {
        media {
          id
          title {
            romaji
            english
            native
          }
          format
          status
          description(asHtml: false)
          startDate { year month day }
          endDate { year month day }
          season
          seasonYear
          episodes
          duration
          countryOfOrigin
          source(version: 2)
          coverImage { extraLarge }
          bannerImage
          genres
          tags {
            name
            rank
          }
          averageScore
          popularity
          favourites
          studios(isMain: true) {
            edges {
              node {
                name
              }
            }
          }
          isAdult
        }
      }
    }
  }
}
`;

const AUTHENTICATED_USER_QUERY = `
query {
  Viewer {
    id
    name
  }
}
`;

export class AniListAPI {
    constructor(private accessToken: string) {}

    private async request<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
        if (!this.accessToken) {
            throw new Error('AniList access token is not set.');
        }

        const options: RequestUrlParam = {
            url: ANILIST_API_URL,
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${this.accessToken}`,
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            body: JSON.stringify({
                query: query,
                variables: variables
            })
        };

        try {
            const response = await requestUrl(options);
            if (response.status !== 200) {
                throw new Error(`AniList API returned status ${response.status}: ${response.text}`);
            }
            const json = response.json;
            if (json.errors) {
                throw new Error(`AniList API Error: ${json.errors.map((e: any) => e.message).join(', ')}`);
            }
            return json.data;
        } catch (error) {
            console.error('Failed to fetch from AniList API:', error);
            throw error;
        }
    }

    async getAuthenticatedUser(): Promise<User> {
        const data = await this.request<{ Viewer: User }>(AUTHENTICATED_USER_QUERY);
        return data.Viewer;
    }

    async fetchUserAnimeList(userId: number, statuses: MediaListStatus[], includeAdult: boolean): Promise<AniListMedia[]> {
        const variables = {
            userId: userId,
            status_in: statuses,
        };

        const data = await this.request<{ MediaListCollection: { lists: { entries: MediaList[] }[] } }>(USER_ANIME_LIST_QUERY, variables);
        
        let allMedia: AniListMedia[] = [];
        if (data.MediaListCollection && data.MediaListCollection.lists) {
            for (const list of data.MediaListCollection.lists) {
                const mediaItems = list.entries.map(entry => entry.media);
                allMedia.push(...mediaItems);
            }
        }

        if (!includeAdult) {
            allMedia = allMedia.filter(media => !media.isAdult);
        }
        
        // Deduplicate in case an anime is in multiple lists (e.g. repeating)
        const uniqueMedia = new Map<number, AniListMedia>();
        for (const media of allMedia) {
            if (!uniqueMedia.has(media.id)) {
                uniqueMedia.set(media.id, media);
            }
        }

        return Array.from(uniqueMedia.values());
    }
}
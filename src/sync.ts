
import { App, Notice, TFile, TFolder, FrontMatterCache, normalizePath } from 'obsidian';
import { AniListAPI } from './anilist';
import { AniListFrontmatter, AniListMedia, AniListSyncSettings, SyncResult } from './types';
import { sanitizeFilename, formatFuzzyDate } from './utils';
import AniListSyncPlugin from './main';

const SYNOPSIS_START_COMMENT = '<!-- SYNOPSIS START -->';
const SYNOPSIS_END_COMMENT = '<!-- SYNOPSIS END -->';

export class SyncManager {
    private app: App;
    private settings: AniListSyncSettings;
    private plugin: AniListSyncPlugin;
    private fileIndex = new Map<number, TFile>();

    constructor(app: App, plugin: AniListSyncPlugin) {
        this.app = app;
        this.plugin = plugin;
        this.settings = plugin.settings;
    }

    private getApi(): AniListAPI | null {
        const token = this.settings.accessToken;
        if (!token) {
            this.plugin.showNotice('AniList access token not found. Please configure it in the settings.');
            return null;
        }
        return new AniListAPI(token);
    }

    async runSync(): Promise<void> {
        const api = this.getApi();
        if (!api || !this.settings.userId) {
            if (!this.settings.userId) {
                this.plugin.showNotice('AniList User ID not set. Please authenticate in settings.');
            }
            return;
        }

        const notice = new Notice('Starting AniList sync...', 0);
        const syncResult: SyncResult = { new: 0, updated: 0, skipped: 0, failed: 0 };

        try {
            await this.ensureFolderExists();
            await this.buildIndex();

            notice.setMessage('Fetching anime list from AniList...');
            const animeList = await api.fetchUserAnimeList(
                parseInt(this.settings.userId, 10),
                this.settings.listStatuses,
                this.settings.includeAdult
            );

            notice.setMessage(`Syncing ${animeList.length} anime...`);
            let processed = 0;

            for (const anime of animeList) {
                try {
                    const result = await this.processAnime(anime);
                    if (result === 'created') syncResult.new++;
                    else if (result === 'updated') syncResult.updated++;
                    else syncResult.skipped++;
                } catch (e) {
                    console.error(`Failed to process anime ${anime.id}:`, e);
                    syncResult.failed++;
                }
                processed++;
                notice.setMessage(`Syncing ${processed}/${animeList.length} anime...`);
            }

            this.settings.lastSync = new Date().toISOString();
            this.settings.lastSyncResult = syncResult;
            await this.plugin.saveSettings();

            notice.setMessage(`AniList sync complete! New: ${syncResult.new}, Updated: ${syncResult.updated}, Skipped: ${syncResult.skipped}, Failed: ${syncResult.failed}`);
        } catch (error) {
            notice.setMessage(`AniList sync failed: ${error.message}`);
            console.error('AniList Sync Error:', error);
        } finally {
            setTimeout(() => notice.hide(), 5000);
        }
    }

    private async processAnime(anime: AniListMedia): Promise<'created' | 'updated' | 'skipped'> {
        const newFrontmatter = this.createFrontmatter(anime);
        const existingFile = this.fileIndex.get(anime.id);

        if (existingFile) {
            return await this.updateNote(existingFile, newFrontmatter, anime);
        } else {
            await this.createNote(newFrontmatter, anime);
            return 'created';
        }
    }
    
    private async createNote(frontmatter: AniListFrontmatter, anime: AniListMedia): Promise<void> {
        const filename = `${frontmatter.anilist_id} - ${sanitizeFilename(frontmatter.title_romaji)}.md`;
        const filePath = normalizePath(`${this.settings.animeNoteFolder}/${filename}`);

        const synopsisBlock = this.createSynopsisBlock(anime.description);
        
        const content = `---\n${this.plugin.stringifyYaml(frontmatter)}---\n\n${synopsisBlock}`;
        
        const newFile = await this.app.vault.create(filePath, content);
        this.fileIndex.set(anime.id, newFile);
    }
    
    private async updateNote(file: TFile, newFrontmatter: AniListFrontmatter, anime: AniListMedia): Promise<'updated' | 'skipped'> {
        let hasChanges = false;
        
        await this.app.fileManager.processFrontMatter(file, (fm) => {
            // Preserve any user-added keys
            for (const key in fm) {
                if (!Object.prototype.hasOwnProperty.call(newFrontmatter, key)) {
                    (newFrontmatter as any)[key] = fm[key];
                }
            }
            
            // Minimal diff check
            for (const key of Object.keys(newFrontmatter) as Array<keyof AniListFrontmatter>) {
                const oldValue = JSON.stringify(fm[key]);
                const newValue = JSON.stringify(newFrontmatter[key]);
                if (oldValue !== newValue) {
                    hasChanges = true;
                    break;
                }
            }
            
            if (hasChanges) {
                Object.assign(fm, newFrontmatter);
            }
        });

        const currentContent = await this.app.vault.read(file);
        const newSynopsisBlock = this.createSynopsisBlock(anime.description);
        const newContent = this.updateSynopsis(currentContent, newSynopsisBlock);

        if (newContent !== currentContent) {
            hasChanges = true;
        }
        
        if (hasChanges) {
            if (newContent !== currentContent) {
                await this.app.vault.modify(file, newContent);
            }
            return 'updated';
        }

        return 'skipped';
    }
    
    private updateSynopsis(content: string, newSynopsis: string): string {
        const synopsisStartIndex = content.indexOf(SYNOPSIS_START_COMMENT);
        const synopsisEndIndex = content.indexOf(SYNOPSIS_END_COMMENT);

        if (synopsisStartIndex !== -1 && synopsisEndIndex !== -1) {
            const preSynopsis = content.substring(0, synopsisStartIndex);
            const postSynopsis = content.substring(synopsisEndIndex + SYNOPSIS_END_COMMENT.length);
            return preSynopsis + newSynopsis + postSynopsis;
        }
        
        // If synopsis block not found, find end of frontmatter and add it.
        const fmEndIndex = content.lastIndexOf('---');
        if (fmEndIndex > 0) {
           return content.substring(0, fmEndIndex + 3) + `\n\n${newSynopsis}` + content.substring(fmEndIndex + 3);
        }

        return content + `\n\n${newSynopsis}`;
    }


    private createFrontmatter(anime: AniListMedia): AniListFrontmatter {
        const sortedTags = anime.tags.sort((a, b) => b.rank - a.rank).map(tag => tag.name);
        const maxTags = this.settings.maxTags > 0 ? this.settings.maxTags : anime.tags.length;

        return {
            anilist_id: anime.id,
            title_romaji: anime.title.romaji,
            title_english: anime.title.english || null,
            title_native: anime.title.native || null,
            format: anime.format,
            status: anime.status,
            episodes: anime.episodes,
            duration: anime.duration,
            season: anime.season,
            season_year: anime.seasonYear,
            genres: anime.genres || [],
            tags: sortedTags.slice(0, maxTags),
            studios: anime.studios.edges.map(edge => edge.node.name) || [],
            source: anime.source,
            average_score: anime.averageScore,
            popularity: anime.popularity,
            favourites: anime.favourites,
            start_date: formatFuzzyDate(anime.startDate),
            end_date: formatFuzzyDate(anime.endDate),
            cover_image: anime.coverImage.extraLarge,
            banner_image: anime.bannerImage,
            updated_at: new Date().toISOString()
        };
    }
    
    private createSynopsisBlock(description: string | null): string {
        if (!description) return '';
        const cleanedDescription = description.replace(/<br>/g, '\n');
        return `${SYNOPSIS_START_COMMENT}\n## Synopsis\n\n${cleanedDescription}\n${SYNOPSIS_END_COMMENT}`;
    }

    async buildIndex(): Promise<void> {
        this.fileIndex.clear();
        const folder = this.app.vault.getAbstractFileByPath(this.settings.animeNoteFolder);
        if (folder instanceof TFolder) {
            const files = folder.children.filter((file): file is TFile => file instanceof TFile);
            for (const file of files) {
                const cache = this.app.metadataCache.getFileCache(file);
                if (cache?.frontmatter?.anilist_id) {
                    this.fileIndex.set(cache.frontmatter.anilist_id, file);
                }
            }
        }
    }
    
    private async ensureFolderExists(): Promise<void> {
        const path = this.settings.animeNoteFolder;
        if (!this.app.vault.getAbstractFileByPath(path)) {
            await this.app.vault.createFolder(path);
        }
    }
}
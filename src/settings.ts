/// <reference types="obsidian" />

import { App, PluginSettingTab, Setting } from 'obsidian';
import AniListSyncPlugin from './main';
import { AniListSyncSettings, MediaListStatus } from './types';
import { AniListAPI } from './anilist';

export const DEFAULT_SETTINGS: AniListSyncSettings = {
    animeNoteFolder: 'AniList',
    accessToken: '',
    userId: '',
    listStatuses: [MediaListStatus.CURRENT, MediaListStatus.PLANNING, MediaListStatus.COMPLETED],
    includeAdult: false,
    maxTags: 10,
    lastSync: 'never',
    lastSyncResult: { new: 0, updated: 0, skipped: 0, failed: 0 }
};

export class AniListSyncSettingTab extends PluginSettingTab {
    plugin: AniListSyncPlugin;
    private userName: string = '';

    constructor(app: App, plugin: AniListSyncPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    async display() {
        this.containerEl.empty();
        this.containerEl.createEl('h2', { text: 'AniList Sync Settings' });

        new Setting(this.containerEl)
            .setName('Anime notes folder')
            .setDesc('The folder where all anime notes will be stored.')
            .addText(text => text
                .setPlaceholder('e.g., Media/Anime')
                .setValue(this.plugin.settings.animeNoteFolder)
                .onChange(async (value) => {
                    this.plugin.settings.animeNoteFolder = value;
                    await this.plugin.saveSettings();
                }));

        this.containerEl.createEl('h3', { text: 'Authentication' });
        
        const desc = this.containerEl.createEl('p');
        desc.createEl('span', { text: 'To get started, you need to provide a personal access token. You can generate one from your ' });
        desc.createEl('a', {
            href: 'https://anilist.co/settings/developer',
            text: 'AniList developer settings',
        });
        desc.createEl('span', { text: '.' });

        new Setting(this.containerEl)
            .setName('AniList Access Token')
            .setDesc('Your personal access token for the AniList API.')
            .addText(text => {
                text
                    .setPlaceholder('Enter your token')
                    .setValue(this.plugin.settings.accessToken)
                    .onChange(async (value) => {
                        this.plugin.settings.accessToken = value.trim();
                        await this.plugin.saveSettings();
                    });
                text.inputEl.type = 'password';
            });

        const authStatusContainer = this.containerEl.createDiv();

        new Setting(this.containerEl)
            .setName('Verify Token')
            .setDesc('Click to verify your token and fetch your User ID.')
            .addButton(button => button
                .setButtonText('Verify')
                .setCta()
                .onClick(async () => {
                    button.setDisabled(true).setButtonText('Verifying...');
                    await this.verifyToken();
                    button.setDisabled(false).setButtonText('Verify');
                    this.display(); // Refresh the entire settings pane
                }));
        
        await this.updateAuthStatus(authStatusContainer);

        this.containerEl.createEl('h3', { text: 'Manual Sync' });

        const manualSyncSetting = new Setting(this.containerEl)
            .setName('Manual Sync')
            .setDesc('Trigger a manual sync of your entire AniList library.')
            .addButton(button => button
                .setButtonText('Refresh Anime Data')
                .onClick(async () => {
                    button.setDisabled(true).setButtonText('Syncing...');
                    await this.plugin.syncManager.runSync();
                    button.setDisabled(false).setButtonText('Refresh Anime Data');
                    this.display(); // Refresh settings to show new sync time
                }));
        
        if (!this.plugin.settings.userId) {
            manualSyncSetting.setDisabled(true);
            manualSyncSetting.setDesc('Trigger a manual sync of your entire AniList library. Please verify your token first.');
        }

        const lastSyncEl = this.containerEl.createDiv({
            cls: 'setting-item-description',
        });
        this.updateLastSyncText(lastSyncEl);

        this.containerEl.createEl('h3', { text: 'Sync Options' });

        new Setting(this.containerEl)
            .setName('Include Adult (18+) Content')
            .setDesc('Toggle whether to include adult-rated anime in the sync.')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.includeAdult)
                .onChange(async (value) => {
                    this.plugin.settings.includeAdult = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(this.containerEl)
            .setName('Maximum tags per anime')
            .setDesc('Limits the number of tags added to the frontmatter, sorted by rank. 0 for all.')
            .addSlider(slider => slider
                .setLimits(0, 50, 5)
                .setValue(this.plugin.settings.maxTags)
                .setDynamicTooltip()
                .onChange(async (value) => {
                    this.plugin.settings.maxTags = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(this.containerEl)
            .setName('List Statuses to Sync')
            .setDesc('Select which of your lists to sync into Obsidian.')
            .addToggle(cb => cb.setValue(this.plugin.settings.listStatuses.includes(MediaListStatus.CURRENT)).setTooltip('Watching').onChange(val => this.toggleStatus(MediaListStatus.CURRENT, val)))
            .addToggle(cb => cb.setValue(this.plugin.settings.listStatuses.includes(MediaListStatus.PLANNING)).setTooltip('Planning').onChange(val => this.toggleStatus(MediaListStatus.PLANNING, val)))
            .addToggle(cb => cb.setValue(this.plugin.settings.listStatuses.includes(MediaListStatus.COMPLETED)).setTooltip('Completed').onChange(val => this.toggleStatus(MediaListStatus.COMPLETED, val)))
            .addToggle(cb => cb.setValue(this.plugin.settings.listStatuses.includes(MediaListStatus.DROPPED)).setTooltip('Dropped').onChange(val => this.toggleStatus(MediaListStatus.DROPPED, val)))
            .addToggle(cb => cb.setValue(this.plugin.settings.listStatuses.includes(MediaListStatus.PAUSED)).setTooltip('Paused').onChange(val => this.toggleStatus(MediaListStatus.PAUSED, val)));
    }

    private async verifyToken() {
        this.plugin.settings.userId = ''; // Clear old user ID
        const token = this.plugin.settings.accessToken;
        if (!token) {
            this.plugin.showNotice('Please enter an access token.');
            await this.plugin.saveSettings();
            return;
        }

        try {
            const api = new AniListAPI(token);
            const user = await api.getAuthenticatedUser();
            this.plugin.settings.userId = user.id.toString();
            this.userName = user.name;
            this.plugin.showNotice(`Successfully authenticated as ${user.name}!`);
        } catch (error) {
            this.plugin.showNotice('Authentication failed. Please check your token.');
            console.error('AniList auth error:', error);
            this.userName = '';
        }
        await this.plugin.saveSettings();
    }
    
    private async updateAuthStatus(container: HTMLElement) {
        container.empty();
        const statusEl = container.createEl('div', { cls: 'setting-item-description' });

        if (this.plugin.settings.userId) {
            if (this.userName) {
                 statusEl.textContent = `Authenticated as: ${this.userName} (ID: ${this.plugin.settings.userId})`;
            } else if (this.plugin.settings.accessToken) {
                const api = new AniListAPI(this.plugin.settings.accessToken);
                try {
                    const user = await api.getAuthenticatedUser();
                    this.userName = user.name;
                    statusEl.textContent = `Authenticated as: ${this.userName} (ID: ${this.plugin.settings.userId})`;
                } catch (e) {
                     statusEl.textContent = `Authenticated with User ID: ${this.plugin.settings.userId} (Could not fetch username)`;
                }
            } else {
                 statusEl.textContent = `Authenticated with User ID: ${this.plugin.settings.userId}`;
            }
        } else {
            statusEl.textContent = 'Not authenticated. Please enter your token and click Verify.';
        }
    }

    private async toggleStatus(status: MediaListStatus, enabled: boolean) {
        if (enabled) {
            if (!this.plugin.settings.listStatuses.includes(status)) {
                this.plugin.settings.listStatuses.push(status);
            }
        } else {
            this.plugin.settings.listStatuses = this.plugin.settings.listStatuses.filter(s => s !== status);
        }
        await this.plugin.saveSettings();
    }
    
    private updateLastSyncText(el: HTMLElement) {
        const { lastSync, lastSyncResult } = this.plugin.settings;
        const result = `(New: ${lastSyncResult.new}, Updated: ${lastSyncResult.updated}, Skipped: ${lastSyncResult.skipped}, Failed: ${lastSyncResult.failed})`;
        el.textContent = `Last successful sync: ${lastSync === 'never' ? 'never' : new Date(lastSync).toLocaleString()} ${lastSync !== 'never' ? result : ''}`;
    }
}
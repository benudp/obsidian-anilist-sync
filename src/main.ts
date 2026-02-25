/// <reference types="obsidian" />

import { App, Notice, Plugin, PluginManifest, stringifyYaml } from 'obsidian';
import { AniListSyncSettingTab, DEFAULT_SETTINGS } from './settings';
import { AniListSyncSettings } from './types';
import { SyncManager } from './sync';

export default class AniListSyncPlugin extends Plugin {
    settings: AniListSyncSettings;
    syncManager: SyncManager;
    // We need to expose a public stringifyYaml because Obsidian's is not exported
    public stringifyYaml: (obj: any) => string;

    // FIX: Add constructor to ensure derived class has access to base Plugin class members.
    constructor(app: App, manifest: PluginManifest) {
        super(app, manifest);
    }

    async onload() {
        await this.loadSettings();
        this.syncManager = new SyncManager(this.app, this);
        this.stringifyYaml = stringifyYaml;

        this.addSettingTab(new AniListSyncSettingTab(this.app, this));

        this.addRibbonIcon('sync', 'Sync AniList Data', () => {
            this.syncManager.runSync();
        });

        this.addCommand({
            id: 'refresh-all-anime',
            name: 'Refresh all anime data',
            callback: () => {
                this.syncManager.runSync();
            },
        });
    }

    onunload() {}

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    showNotice(message: string) {
        new Notice(message);
    }
}
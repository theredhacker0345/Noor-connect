import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Sync versions between package.json and android/app/build.gradle
function syncVersion() {
    try {
        const pkgPath = path.join(rootDir, 'package.json');
        const gradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
        const tauriPath = path.join(rootDir, 'src-tauri', 'tauri.conf.json');
        const cargoPath = path.join(rootDir, 'src-tauri', 'Cargo.toml');

        if (!fs.existsSync(pkgPath) || !fs.existsSync(gradlePath)) {
            console.log('Skipping version sync: package.json or build.gradle not found');
            return;
        }

        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const version = pkg.version;

        // Keep the Linux (Tauri) package version aligned with the mobile/web build.
        if (fs.existsSync(tauriPath)) {
            const tauri = JSON.parse(fs.readFileSync(tauriPath, 'utf8'));
            if (tauri.version !== version) {
                tauri.version = version;
                fs.writeFileSync(tauriPath, JSON.stringify(tauri, null, 2) + '\n');
                console.log(`Updated tauri.conf.json to ${version}`);
            }
        }
        if (fs.existsSync(cargoPath)) {
            const cargo = fs.readFileSync(cargoPath, 'utf8');
            const updatedCargo = cargo.replace(/^version\s*=\s*"[^"]+"/m, `version = "${version}"`);
            if (updatedCargo !== cargo) {
                fs.writeFileSync(cargoPath, updatedCargo);
                console.log(`Updated Cargo.toml to ${version}`);
            }
        }

        let gradleContent = fs.readFileSync(gradlePath, 'utf8');
        let updated = false;

        // Update versionName
        const versionNameRegex = /versionName\s+"[^"]+"/;
        const newVersionName = `versionName "${version}"`;
        if (versionNameRegex.test(gradleContent)) {
            const current = gradleContent.match(versionNameRegex)[0];
            if (current !== newVersionName) {
                gradleContent = gradleContent.replace(versionNameRegex, newVersionName);
                updated = true;
                console.log(`Updated versionName to ${version}`);
            }
        }

        // Auto-increment versionCode if version changed
        if (updated) {
            const versionCodeRegex = /versionCode\s+(\d+)/;
            const match = gradleContent.match(versionCodeRegex);
            if (match) {
                const currentCode = parseInt(match[1]);
                const newCode = currentCode + 1;
                gradleContent = gradleContent.replace(versionCodeRegex, `versionCode ${newCode}`);
                console.log(`Incremented versionCode to ${newCode}`);
            }
        }

        if (updated) {
            fs.writeFileSync(gradlePath, gradleContent);
            console.log('Successfully synced Android versions with package.json');
        } else {
            console.log('Versions are already in sync.');
        }

    } catch (error) {
        console.error('Error syncing versions:', error);
    }
}

syncVersion();

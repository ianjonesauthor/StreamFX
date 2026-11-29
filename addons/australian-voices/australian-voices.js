
/*
 * StreamFX Live - Australian English Voice Add-on
 * @imjonesauthor
 *
 * Uses voices installed in Windows and exposed by Chrome.
 * No external API, training, or additional service required.
 */

(() => {
    'use strict';

    const AUSTRALIAN_LANGUAGE = /^en[-_]AU$/i;

    function getAvailableVoices() {
        if (!('speechSynthesis' in window)) return [];

        return speechSynthesis.getVoices() || [];
    }

    function isAustralianVoice(voice) {
        return AUSTRALIAN_LANGUAGE.test(voice.lang || '');
    }

    function createVoiceOption(voice) {
        const option = document.createElement('option');

        option.value = voice.name;
        option.textContent = `${voice.name} (${voice.lang})`;

        return option;
    }

    function populateVoiceSelect(select, selectedVoice, includeDefault) {
        if (!select) return;

        const voices = getAvailableVoices();

        const australianVoices = voices
            .filter(isAustralianVoice)
            .sort((a, b) => a.name.localeCompare(b.name));

        const otherVoices = voices
            .filter(voice => !isAustralianVoice(voice))
            .sort((a, b) => {
                const langCompare = (a.lang || '').localeCompare(b.lang || '');
                return langCompare || a.name.localeCompare(b.name);
            });

        select.replaceChildren();

        if (includeDefault) {
            const defaultOption = document.createElement('option');
            defaultOption.value = '';
            defaultOption.textContent = 'Use browser default voice';
            select.appendChild(defaultOption);
        }

        if (australianVoices.length) {
            const australianGroup = document.createElement('optgroup');
            australianGroup.label = '🇦🇺 Australian English';

            australianVoices.forEach(voice => {
                australianGroup.appendChild(createVoiceOption(voice));
            });

            select.appendChild(australianGroup);
        } else {
            const unavailable = document.createElement('option');
            unavailable.value = '';
            unavailable.disabled = true;
            unavailable.textContent =
                'No Australian voices detected - see Windows Speech settings';

            select.appendChild(unavailable);
        }

        if (otherVoices.length) {
            const otherGroup = document.createElement('optgroup');
            otherGroup.label = 'Other Available Voices';

            otherVoices.forEach(voice => {
                otherGroup.appendChild(createVoiceOption(voice));
            });

            select.appendChild(otherGroup);
        }

        select.value = selectedVoice || '';

        if (selectedVoice && select.value !== selectedVoice) {
            select.value = '';
        }
    }

    function refreshAustralianVoices() {
        if (!('speechSynthesis' in window)) return;

        const voices = getAvailableVoices();

        if (!voices.length) return;

        window.availableTTSVoices = voices;

        const defaultSelect = document.getElementById('ttsDefaultVoice');

        if (defaultSelect) {
            const selected = window.ttsSettings?.defaultVoice || '';
            populateVoiceSelect(defaultSelect, selected, true);
        }

        const userContainer = document.getElementById('ttsUserList');

        if (userContainer) {
            userContainer.querySelectorAll('.tts-user-row select')
                .forEach(select => {
                    const row = select.closest('.tts-user-row');
                    const user = row?.dataset.user;

                    const selected =
                        window.ttsSettings?.users?.[user]?.voice || '';

                    populateVoiceSelect(select, selected, true);
                });
        }

        const australianCount = voices.filter(isAustralianVoice).length;

        const status = document.getElementById('ttsSaveStatus');

        if (status) {
            status.textContent = australianCount
                ? `🇦🇺 ${australianCount} Australian English voice(s) detected.`
                : 'No Australian voices installed in Windows/Chrome yet.';
        }
    }

    function initialiseAustralianVoiceAddon() {
        if (!('speechSynthesis' in window)) {
            console.warn('StreamFX: Speech synthesis is unavailable.');
            return;
        }

        const originalRender = window.renderTTSUsers;

        if (typeof originalRender === 'function') {
            window.renderTTSUsers = function (...args) {
                originalRender.apply(this, args);
                refreshAustralianVoices();
            };
        }

        const originalLoad = window.loadTTSVoices;

        if (typeof originalLoad === 'function') {
            window.loadTTSVoices = function (...args) {
                originalLoad.apply(this, args);
                refreshAustralianVoices();
            };
        }

        speechSynthesis.onvoiceschanged = () => {
            refreshAustralianVoices();
        };

        refreshAustralianVoices();
    }

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            initialiseAustralianVoiceAddon,
            { once: true }
        );
    } else {
        initialiseAustralianVoiceAddon();
    }

    console.info('StreamFX Australian English Voice Add-on loaded.');
})();

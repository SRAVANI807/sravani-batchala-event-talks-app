// Application State
let appState = {
    releases: [],
    filterType: 'all',
    searchQuery: '',
    selectedUpdate: null
};

// DOM Elements
const elements = {
    refreshBtn: document.getElementById('refresh-btn'),
    cacheStatus: document.getElementById('cache-status'),
    searchInput: document.getElementById('search-input'),
    clearSearch: document.getElementById('clear-search'),
    filterBadges: document.querySelectorAll('.filter-badge'),
    feedLoader: document.getElementById('feed-loader'),
    feedError: document.getElementById('feed-error'),
    errorMessage: document.getElementById('error-message'),
    retryBtn: document.getElementById('retry-btn'),
    feedEmpty: document.getElementById('feed-empty'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    feedTimeline: document.getElementById('feed-timeline'),
    
    // Modal
    tweetModal: document.getElementById('tweet-modal'),
    closeModalBtn: document.getElementById('close-modal-btn'),
    previewType: document.getElementById('preview-type'),
    previewDate: document.getElementById('preview-date'),
    previewHtmlContent: document.getElementById('preview-html-content'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    charCount: document.getElementById('char-count'),
    charProgressBar: document.getElementById('char-progress-bar'),
    copyTweetBtn: document.getElementById('copy-tweet-btn'),
    submitTweetBtn: document.getElementById('submit-tweet-btn'),
    
    // Toast
    toast: document.getElementById('toast-notification'),
    toastMessage: document.getElementById('toast-message')
};

// Character Limit Constants
const TWEET_LIMIT = 280;

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchReleases();
});

// Event Listeners Setup
function setupEventListeners() {
    // Refresh Actions
    elements.refreshBtn.addEventListener('click', () => fetchReleases(true));
    elements.retryBtn.addEventListener('click', () => fetchReleases(true));
    
    // Search Actions
    elements.searchInput.addEventListener('input', handleSearchInput);
    elements.clearSearch.addEventListener('click', handleClearSearch);
    
    // Filter Actions
    elements.filterBadges.forEach(badge => {
        badge.addEventListener('click', () => {
            elements.filterBadges.forEach(b => b.classList.remove('active'));
            badge.classList.add('active');
            appState.filterType = badge.dataset.type;
            renderFeed();
        });
    });
    
    elements.resetFiltersBtn.addEventListener('click', () => {
        appState.filterType = 'all';
        appState.searchQuery = '';
        elements.searchInput.value = '';
        elements.clearSearch.classList.add('hidden');
        elements.filterBadges.forEach(b => {
            b.classList.toggle('active', b.dataset.type === 'all');
        });
        renderFeed();
    });
    
    // Modal Actions
    elements.closeModalBtn.addEventListener('click', closeTweetModal);
    elements.tweetModal.addEventListener('click', (e) => {
        if (e.target === elements.tweetModal) closeTweetModal();
    });
    elements.tweetTextarea.addEventListener('input', updateCharCount);
    elements.copyTweetBtn.addEventListener('click', copyTweetToClipboard);
    elements.submitTweetBtn.addEventListener('click', submitTweet);
}

// Fetch release notes from backend
async function fetchReleases(forceRefresh = false) {
    showState('loading');
    
    // Update button loading state
    elements.refreshBtn.disabled = true;
    const spinner = elements.refreshBtn.querySelector('.spinner-icon');
    const refreshIcon = elements.refreshBtn.querySelector('.refresh-icon');
    spinner.classList.remove('hidden');
    refreshIcon.classList.add('hidden');
    
    // Update status bar
    const statusDot = document.querySelector('.status-dot');
    statusDot.className = 'status-dot loading';
    elements.cacheStatus.textContent = forceRefresh ? 'Fetching live feed...' : 'Loading cached updates...';
    
    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        
        if (data.status === 'success') {
            appState.releases = data.entries || [];
            
            // Render Cache Status text
            if (data.last_fetched) {
                const fetchTime = new Date(data.last_fetched);
                elements.cacheStatus.textContent = `Feed loaded (Cached at ${fetchTime.toLocaleTimeString()})`;
            } else {
                elements.cacheStatus.textContent = 'Feed loaded successfully';
            }
            statusDot.className = 'status-dot';
            
            if (data.warning) {
                showToast(data.warning);
            }
            
            renderFeed();
        } else {
            throw new Error(data.message || 'Failed to fetch release notes');
        }
    } catch (error) {
        console.error('Fetch error:', error);
        statusDot.className = 'status-dot error';
        elements.cacheStatus.textContent = 'Failed to load feed';
        elements.errorMessage.textContent = error.message || 'Unable to load release notes from Google Cloud.';
        showState('error');
    } finally {
        // Restore button state
        elements.refreshBtn.disabled = false;
        spinner.classList.add('hidden');
        refreshIcon.classList.remove('hidden');
    }
}

// Search handling
function handleSearchInput(e) {
    appState.searchQuery = e.target.value.toLowerCase().trim();
    if (appState.searchQuery) {
        elements.clearSearch.classList.remove('hidden');
    } else {
        elements.clearSearch.classList.add('hidden');
    }
    renderFeed();
}

function handleClearSearch() {
    elements.searchInput.value = '';
    appState.searchQuery = '';
    elements.clearSearch.classList.add('hidden');
    renderFeed();
}

// Render feed UI based on state filters
function renderFeed() {
    const timeline = elements.feedTimeline;
    timeline.innerHTML = '';
    
    // Process and filter updates
    let dateGroups = [];
    let matchCount = 0;
    
    appState.releases.forEach(entry => {
        // Filter individual updates within the entry
        const filteredUpdates = entry.updates.filter(update => {
            const matchesType = appState.filterType === 'all' || update.type === appState.filterType;
            
            // Search matches tag name, html text content, or date
            const cleanText = stripHtml(update.content).toLowerCase();
            const matchesSearch = !appState.searchQuery || 
                                  cleanText.includes(appState.searchQuery) || 
                                  update.type.toLowerCase().includes(appState.searchQuery) ||
                                  entry.date.toLowerCase().includes(appState.searchQuery);
                                  
            return matchesType && matchesSearch;
        });
        
        if (filteredUpdates.length > 0) {
            dateGroups.push({
                date: entry.date,
                link: entry.link,
                updated: entry.updated,
                updates: filteredUpdates
            });
            matchCount += filteredUpdates.length;
        }
    });
    
    // Handle state visualization
    if (appState.releases.length === 0) {
        // Handled in fetch by default error, but fallback
        showState('empty');
        return;
    }
    
    if (matchCount === 0) {
        showState('empty');
        return;
    }
    
    showState('content');
    
    // Render the groups
    dateGroups.forEach(group => {
        const groupEl = document.createElement('div');
        groupEl.className = 'date-group';
        
        // Convert ISO date string if possible to get short date/relative
        let relativeText = '';
        if (group.updated) {
            try {
                const dateObj = new Date(group.updated);
                relativeText = getRelativeTimeString(dateObj);
            } catch (e) {}
        }
        
        groupEl.innerHTML = `
            <div class="date-sidebar">
                <div class="date-sticky">
                    <div class="date-heading">${group.date}</div>
                    ${relativeText ? `<div class="date-subtext">${relativeText}</div>` : ''}
                </div>
            </div>
            <div class="updates-list"></div>
        `;
        
        const listEl = groupEl.querySelector('.updates-list');
        
        group.updates.forEach((update, idx) => {
            const cardId = `update-${group.date.replace(/[^a-zA-Z0-9]/g, '_')}-${idx}`;
            const card = document.createElement('div');
            card.className = 'update-card';
            card.id = cardId;
            
            // Custom CSS class badge
            const badgeClass = `badge-${update.type.toLowerCase()}`;
            
            card.innerHTML = `
                <div class="card-header">
                    <span class="badge ${badgeClass}">${update.type}</span>
                    <button class="tweet-action-btn" title="Select and Tweet about this update">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                        </svg>
                    </button>
                </div>
                <div class="card-content">
                    ${update.content}
                </div>
            `;
            
            // Set up click handlers
            // Selecting card
            card.addEventListener('click', (e) => {
                // If they clicked on a link inside the card, don't trigger selection/modal
                if (e.target.tagName === 'A') return;
                
                // Toggle selection
                document.querySelectorAll('.update-card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
                
                // Show tweet modal
                openTweetComposer(update, group.date, group.link);
            });
            
            // Or explicitly clicking the tweet button
            const tweetBtn = card.querySelector('.tweet-action-btn');
            tweetBtn.addEventListener('click', (e) => {
                e.stopPropagation(); // Stop card click from firing twice
                document.querySelectorAll('.update-card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
                openTweetComposer(update, group.date, group.link);
            });
            
            listEl.appendChild(card);
        });
        
        timeline.appendChild(groupEl);
    });
}

// Utility to switch states in DOM
function showState(state) {
    elements.feedLoader.classList.add('hidden');
    elements.feedError.classList.add('hidden');
    elements.feedEmpty.classList.add('hidden');
    elements.feedTimeline.classList.add('hidden');
    
    if (state === 'loading') {
        elements.feedLoader.classList.remove('hidden');
    } else if (state === 'error') {
        elements.feedError.classList.remove('hidden');
    } else if (state === 'empty') {
        elements.feedEmpty.classList.remove('hidden');
    } else if (state === 'content') {
        elements.feedTimeline.classList.remove('hidden');
    }
}

// Open tweet modal composer and pre-populate content
function openTweetComposer(update, date, link) {
    appState.selectedUpdate = { update, date, link };
    
    // Set preview details
    elements.previewType.textContent = update.type;
    elements.previewType.className = `badge badge-${update.type.toLowerCase()}`;
    elements.previewDate.textContent = date;
    elements.previewHtmlContent.innerHTML = update.content;
    
    // Generate text template for the tweet
    const textBody = stripHtml(update.content).trim();
    
    // Format: 📢 BigQuery [Type] ([Date]): Description... \n\nRead more: URL \n#BigQuery #GoogleCloud
    const header = `📢 BigQuery ${update.type} (${date}):\n`;
    const footer = `\n\nRead more: ${link}\n#BigQuery #GoogleCloud`;
    
    // In Twitter, URLs are automatically shortened to 23 characters.
    // However, in standard HTML textareas, they count as their literal length.
    // To be safe and keep things simple for the textarea validation:
    const literalLinkLen = link.length;
    const footerLiteralLen = `\n\nRead more: ${link}\n#BigQuery #GoogleCloud`.length;
    
    const maxDescLen = TWEET_LIMIT - header.length - footerLiteralLen;
    let truncatedDesc = textBody;
    
    if (textBody.length > maxDescLen) {
        truncatedDesc = textBody.substring(0, maxDescLen - 3) + '...';
    }
    
    const initialTweet = `${header}${truncatedDesc}${footer}`;
    
    elements.tweetTextarea.value = initialTweet;
    elements.tweetModal.classList.remove('hidden');
    
    updateCharCount();
    elements.tweetTextarea.focus();
}

// Close tweet modal
function closeTweetModal() {
    elements.tweetModal.classList.add('hidden');
    appState.selectedUpdate = null;
    document.querySelectorAll('.update-card').forEach(c => c.classList.remove('selected'));
}

// Character counter and circular progress ring updater
function updateCharCount() {
    const text = elements.tweetTextarea.value;
    const len = text.length;
    const remaining = TWEET_LIMIT - len;
    
    // Update numerical counter
    elements.charCount.textContent = remaining;
    
    // Update circular progress ring
    // SVG dasharray circumference for r=12 is 2 * Math.PI * 12 ≈ 75.398
    const maxCircumference = 75.398;
    const pct = Math.max(0, Math.min(100, (len / TWEET_LIMIT) * 100));
    const offset = maxCircumference - (pct / 100) * maxCircumference;
    
    elements.charProgressBar.style.strokeDashoffset = offset;
    
    // Color states based on remaining chars
    if (remaining < 0) {
        elements.charCount.classList.add('danger');
        elements.charProgressBar.className.baseVal = 'char-progress-val danger';
        elements.submitTweetBtn.disabled = true;
    } else if (remaining <= 20) {
        elements.charCount.classList.remove('danger');
        elements.charCount.classList.add('warning'); // custom class if needed
        elements.charProgressBar.className.baseVal = 'char-progress-val warning';
        elements.submitTweetBtn.disabled = false;
    } else {
        elements.charCount.classList.remove('danger');
        elements.charCount.classList.remove('warning');
        elements.charProgressBar.className.baseVal = 'char-progress-val';
        elements.submitTweetBtn.disabled = false;
    }
}

// Copy tweet to clipboard
function copyTweetToClipboard() {
    const text = elements.tweetTextarea.value;
    navigator.clipboard.writeText(text).then(() => {
        showToast('Tweet copied to clipboard!');
    }).catch(err => {
        console.error('Failed to copy text: ', err);
        showToast('Failed to copy to clipboard.');
    });
}

// Send user to Twitter with Web Intent
function submitTweet() {
    const text = elements.tweetTextarea.value;
    if (text.length > TWEET_LIMIT) {
        showToast('Tweet is too long!');
        return;
    }
    
    const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(twitterIntentUrl, '_blank', 'width=550,height=420,menubar=no,toolbar=no,status=no');
    closeTweetModal();
}

// Helper: Strip HTML tags to make text plain
function stripHtml(html) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    
    // Custom replacements for list items to render cleanly in text format
    const listItems = tempDiv.querySelectorAll('li');
    listItems.forEach(li => {
        li.textContent = `• ${li.textContent.trim()}\n`;
    });
    
    return tempDiv.textContent || tempDiv.innerText || '';
}

// Helper: Toast Manager
let toastTimeout;
function showToast(message) {
    clearTimeout(toastTimeout);
    elements.toastMessage.textContent = message;
    elements.toast.classList.remove('hidden');
    
    toastTimeout = setTimeout(() => {
        elements.toast.classList.add('hidden');
    }, 3000);
}

// Helper: Get Relative Time String (e.g. "yesterday", "2 days ago", etc.)
function getRelativeTimeString(date) {
    const now = new Date();
    const diffTime = Math.abs(now - date);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    const timeDiffSeconds = Math.floor((now - date) / 1000);
    const timeDiffMinutes = Math.floor(timeDiffSeconds / 60);
    const timeDiffHours = Math.floor(timeDiffMinutes / 60);
    
    if (timeDiffSeconds < 60) {
        return 'just now';
    } else if (timeDiffMinutes < 60) {
        return `${timeDiffMinutes} minute${timeDiffMinutes > 1 ? 's' : ''} ago`;
    } else if (timeDiffHours < 24) {
        return `${timeDiffHours} hour${timeDiffHours > 1 ? 's' : ''} ago`;
    } else if (diffDays === 1) {
        return 'today';
    } else if (diffDays === 2) {
        return 'yesterday';
    } else if (diffDays < 7) {
        return `${diffDays - 1} days ago`;
    } else {
        // fall back to format date briefly
        return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }
}

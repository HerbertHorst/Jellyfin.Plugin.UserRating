(function() {
    'use strict';

    // The script can end up in index.html twice (old file patch + File Transformation).
    if (window.__userRatingsLoaded) {
        console.log('[UserRatings] Already loaded, skipping');
        return;
    }
    window.__userRatingsLoaded = true;

    // ------------------------------------------------------------------
    // URL change detection. Jellyfin 12 (React Router) navigates with
    // history.pushState, which fires neither "hashchange" nor "popstate".
    // Wrap pushState/replaceState so we notice every navigation.
    // ------------------------------------------------------------------
    const locationListeners = [];
    let lastKnownHref = window.location.href;

    function notifyLocationChange() {
        if (window.location.href === lastKnownHref) return;
        lastKnownHref = window.location.href;
        for (const listener of locationListeners) {
            try {
                listener();
            } catch (error) {
                console.error('[UserRatings] Location listener error:', error);
            }
        }
    }

    function onLocationChange(listener) {
        locationListeners.push(listener);
    }

    for (const method of ['pushState', 'replaceState']) {
        const original = window.history[method];
        window.history[method] = function () {
            const result = original.apply(this, arguments);
            notifyLocationChange();
            return result;
        };
    }
    // For real browser navigations also re-check the overview directly, even if
    // an earlier URL change went unnoticed (syncOverviewWithUrl is idempotent).
    for (const eventName of ['popstate', 'hashchange']) {
        window.addEventListener(eventName, () => {
            notifyLocationChange();
            syncOverviewWithUrl();
        });
    }
    // Safety net in case something else replaces the history methods
    setInterval(notifyLocationChange, 500);

    // Bump on every change to the web script, so the browser console shows
    // which script version is actually running.
    const SCRIPT_REVISION = '2.0.1';
    console.log(`[UserRatings] Loading plugin... (script ${SCRIPT_REVISION})`);
    window.__userRatingsScriptRevision = SCRIPT_REVISION;

    // CSS for inline ratings UI
    const style = document.createElement('style');
    style.textContent = `
        .user-ratings-container {
            background: rgba(0, 0, 0, 0.15);
            backdrop-filter: blur(10px);
            border-radius: 10px;
            padding: 1.8em 2em;
            margin-top: 2em;
            margin-bottom: 2em;
            border: 1px solid rgba(255, 255, 255, 0.08);
            box-sizing: border-box;
        }
        .user-ratings-container * {
            box-sizing: border-box;
        }
        .user-ratings-header {
            font-size: 1.3em;
            font-weight: 500;
            margin-bottom: 1.2em;
            color: #ffffff;
            display: flex;
            align-items: center;
            gap: 1em;
            flex-wrap: wrap;
        }
        .user-ratings-average {
            color: #ffd700;
            font-size: 1.1em;
        }
        .user-ratings-my-rating {
            margin-bottom: 1.5em;
            padding-bottom: 1.5em;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }
        .user-ratings-section-title {
            font-size: 1.15em;
            margin-bottom: 0.3em;
            color: #ffffff;
            font-weight: 600;
        }
        .user-ratings-section-subtitle {
            font-size: 0.9em;
            color: rgba(255, 255, 255, 0.5);
            margin-bottom: 0.8em;
        }
        .rating-form-row {
            display: block;
            margin-top: 0.5em;
        }
        .rating-form-section {
            margin-bottom: 1.6em;
        }
        .star-rating-container {
            display: flex;
            align-items: center;
            gap: 0.8em;
            margin-bottom: 0.5em;
        }
        .star-rating {
            display: inline-flex;
            gap: 0.25em;
            cursor: pointer;
            font-size: 1.9em;
        }
        .star-rating .star {
            color: rgba(255, 255, 255, 0.15);
            transition: color 0.2s, transform 0.15s;
            cursor: pointer;
            filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.3));
        }
        .star-rating .star.filled {
            color: #ffd700;
        }
        .star-rating .star:hover {
            color: #ffed4e;
            transform: scale(1.15);
        }
        .rating-prompt {
            color: rgba(255, 255, 255, 0.5);
            font-size: 0.9em;
        }
        .rating-note-input {
            width: 100%;
            padding: 1em;
            background: rgba(0, 0, 0, 0.2);
            border: 1px solid rgba(255, 255, 255, 0.2);
            border-radius: 8px;
            color: white;
            font-size: 0.95em;
            font-family: inherit;
            transition: border-color 0.2s, background 0.2s;
            resize: vertical;
            min-height: 100px;
            line-height: 1.6;
        }
        .rating-note-input:focus {
            outline: none;
            border-color: #00a4dc;
            background: rgba(0, 0, 0, 0.3);
            box-shadow: 0 0 0 1px #00a4dc;
        }
        .rating-note-input::placeholder {
            color: rgba(255, 255, 255, 0.35);
        }
        .rating-char-count {
            font-size: 0.85em;
            color: rgba(255, 255, 255, 0.4);
            margin-top: 0.5em;
        }
        .rating-char-count.error {
            color: #ff6b6b;
        }
        .rating-actions {
            margin-top: 1.2em;
            display: flex;
            gap: 0.75em;
            flex-wrap: wrap;
        }
        .rating-actions button {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-sizing: border-box;
            outline: 0;
            margin: 0;
            cursor: pointer;
            user-select: none;
            vertical-align: middle;
            text-decoration: none;
            font-family: inherit;
            font-weight: 500;
            font-size: 0.9375rem;
            line-height: 1.75;
            letter-spacing: 0.02857em;
            text-transform: uppercase;
            min-width: 64px;
            padding: 8px 22px;
            border-radius: 4px;
            transition: background-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms, box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms, border-color 250ms cubic-bezier(0.4, 0, 0.2, 1) 0ms;
            border: 0;
        }
        .rating-actions .save-btn {
            background-color: #e53935;
            color: #fff;
            box-shadow: 0px 3px 1px -2px rgba(0,0,0,0.2), 0px 2px 2px 0px rgba(0,0,0,0.14), 0px 1px 5px 0px rgba(0,0,0,0.12);
            flex: 1;
            min-width: 200px;
        }
        .rating-actions .save-btn:hover:not(:disabled) {
            background-color: #d32f2f;
            box-shadow: 0px 2px 4px -1px rgba(0,0,0,0.2), 0px 4px 5px 0px rgba(0,0,0,0.14), 0px 1px 10px 0px rgba(0,0,0,0.12);
        }
        .rating-actions .save-btn:active:not(:disabled) {
            box-shadow: 0px 5px 5px -3px rgba(0,0,0,0.2), 0px 8px 10px 1px rgba(0,0,0,0.14), 0px 3px 14px 2px rgba(0,0,0,0.12);
        }
        .rating-actions .save-btn:disabled {
            background-color: rgba(255, 255, 255, 0.12);
            color: rgba(255, 255, 255, 0.3);
            cursor: default;
            pointer-events: none;
            box-shadow: none;
        }
        .rating-actions .delete-btn {
            background-color: transparent;
            color: rgba(255, 255, 255, 0.7);
            border: 1px solid rgba(255, 255, 255, 0.23);
            padding: 7px 21px;
        }
        .rating-actions .delete-btn:hover {
            background-color: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.23);
        }
        .rating-actions .delete-btn:active {
            background-color: rgba(255, 255, 255, 0.12);
        }
        .user-ratings-all {
            margin-top: 1.5em;
        }
        .rating-item {
            margin: 0.75em 0;
            padding: 1em;
            background: rgba(0, 0, 0, 0.12);
            border-radius: 8px;
            color: #ffffff;
            border: 1px solid rgba(255, 255, 255, 0.05);
        }
        .rating-item-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 0.5em;
            flex-wrap: wrap;
            gap: 0.5em;
        }
        .rating-item-user {
            font-weight: 500;
            color: #ffffff;
        }
        .rating-item-stars {
            color: #ffd700;
            margin-left: 0.5em;
        }
        .rating-item-date {
            font-size: 0.85em;
            color: rgba(255, 255, 255, 0.5);
        }
        .rating-item-note {
            margin-top: 0.5em;
            opacity: 0.9;
            font-size: 0.95em;
            color: #e0e0e0;
            line-height: 1.4;
        }

        /* Overview cards: "who rated what" panel shown while hovering a card */
        .ur-card-hover {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            box-sizing: border-box;
            /* top padding leaves room for the average badge in the corner */
            padding: 2.9em 0.6em 0.5em;
            background: rgba(0, 0, 0, 0.72);
            border-radius: 0.2em;
            display: flex;
            flex-direction: column;
            gap: 0.3em;
            overflow: hidden;
            text-align: left;
            font-size: 0.9em;
            line-height: 1.3;
            color: #fff;
            opacity: 0;
            transition: opacity 0.15s ease;
            /* never catch clicks: the card link underneath must stay clickable */
            pointer-events: none;
        }
        @media (hover: hover) {
            .card:hover .ur-card-hover,
            .card:focus-within .ur-card-hover {
                opacity: 1;
            }
        }
        /* touch devices: toggled by tapping the average badge */
        .card.ur-card-hover-pinned .ur-card-hover {
            opacity: 1;
        }
        .ur-card-hover-row {
            display: flex;
            align-items: baseline;
            gap: 0.5em;
            min-width: 0;
            white-space: nowrap;
        }
        .ur-card-hover-score {
            flex: none;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
        }
        .ur-card-hover-star {
            color: #ffd700;
            margin-right: 0.25em;
        }
        .ur-card-hover-user {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            font-weight: 600;
        }
        .ur-card-hover-more {
            color: rgba(255, 255, 255, 0.65);
            font-size: 0.9em;
        }
    `;
    document.head.appendChild(style);

    let currentItemId = null;
    let currentRating = 0;
    let isInjecting = false; // Flag to prevent concurrent injections
    let hasTriedRefresh = false; // Flag to prevent infinite refresh loops
    let softRetryCount = 0; // Soft re-injection attempts for the current page
    const maxSoftRetries = 5;

    // The Jellyfin web client keeps previously visited pages in the DOM (hidden,
    // for fast back-navigation). A plain document.querySelector() therefore often
    // matches a hidden, stale detail page. Always work on the visible one.
    function isVisible(el) {
        return !!el && !el.classList.contains('hide') && el.getClientRects().length > 0;
    }

    function getActiveDetailPage() {
        for (const page of document.querySelectorAll('.itemDetailPage')) {
            if (isVisible(page)) {
                return page;
            }
        }
        // Fallback: any visible page that contains detail content
        for (const page of document.querySelectorAll('[data-role="page"]')) {
            if (isVisible(page) && page.querySelector('.detailPagePrimaryContent')) {
                return page;
            }
        }
        return null;
    }

    function getActiveRatingsUI() {
        const page = getActiveDetailPage();
        return page ? page.querySelector('#user-ratings-ui') : null;
    }

    function removeAllRatingsUI() {
        document.querySelectorAll('#user-ratings-ui').forEach(el => el.remove());
    }

    function createStarRating(rating, interactive, onHover, onClick) {
        const container = document.createElement('div');
        container.className = 'star-rating';
        let currentSelectedRating = rating;
        
        for (let i = 1; i <= 5; i++) {
            const star = document.createElement('span');
            star.className = 'star' + (i <= rating ? ' filled' : '');
            star.textContent = '★';
            star.dataset.rating = i;
            
            if (interactive) {
                star.addEventListener('mouseenter', () => onHover(i));
                star.addEventListener('click', () => {
                    currentSelectedRating = i;
                    onClick(i);
                });
            }
            
            container.appendChild(star);
        }
        
        if (interactive) {
            container.addEventListener('mouseleave', () => onHover(currentSelectedRating));
        }
        
        return container;
    }

    function updateStarDisplay(container, rating) {
        const stars = container.querySelectorAll('.star');
        stars.forEach((star, index) => {
            if (index < rating) {
                star.classList.add('filled');
            } else {
                star.classList.remove('filled');
            }
        });
    }

    // All plugin API calls go through Jellyfin's own ApiClient. It adds the
    // "Authorization: MediaBrowser ... Token=..." header; the old X-Emby-Token
    // header is disabled by default since Jellyfin 12.
    async function apiRequest(path, method = 'GET') {
        try {
            return await ApiClient.fetch({
                url: ApiClient.getUrl(path),
                type: method,
                dataType: 'json',
                headers: { accept: 'application/json' }
            });
        } catch (error) {
            // ApiClient rejects with the fetch Response for HTTP errors
            if (error && typeof error.status === 'number') {
                let body = null;
                try {
                    body = await error.json();
                } catch (e) {
                    // no JSON body
                }
                const err = new Error((body && body.message) || `Server error: ${error.status}`);
                err.status = error.status;
                throw err;
            }
            throw error;
        }
    }

    async function loadRatings(itemId) {
        try {
            const data = await apiRequest(`api/UserRatings/Item/${itemId}`);
            console.log('[UserRatings] Loaded ratings:', data);
            return data;
        } catch (error) {
            console.error('[UserRatings] Error loading ratings:', error);
            return { ratings: [], averageRating: 0, totalRatings: 0 };
        }
    }

    async function loadMyRating(itemId) {
        try {
            return await apiRequest(`api/UserRatings/MyRating/${itemId}`);
        } catch (error) {
            console.error('[UserRatings] Error loading my rating:', error);
            return null;
        }
    }

    async function saveRating(itemId, rating, note) {
        try {
            // The server takes the user from the access token
            return await apiRequest(`api/UserRatings/Rate?itemId=${itemId}&rating=${rating}${note ? '&note=' + encodeURIComponent(note) : ''}`, 'POST');
        } catch (error) {
            console.error('[UserRatings] Error saving rating:', error);
            return { success: false, message: error.message };
        }
    }

    async function deleteRating(itemId) {
        try {
            return await apiRequest(`api/UserRatings/Rating?itemId=${itemId}`, 'DELETE');
        } catch (error) {
            console.error('[UserRatings] Error deleting rating:', error);
            return { success: false, message: error.message };
        }
    }

    function seamlessPageRefresh(itemId, force = false) {
        // This used to call window.location.reload(), which made the whole web
        // client render twice (first without, then with the ratings UI).
        // Instead, drop the misplaced UI and inject again into the visible page.
        if (softRetryCount >= maxSoftRetries) {
            console.log('[UserRatings] Giving up re-injection for this page');
            isInjecting = false;
            return;
        }
        softRetryCount++;
        console.log(`[UserRatings] Re-injecting UI (${softRetryCount}/${maxSoftRetries})`);
        removeAllRatingsUI();
        isInjecting = false;
        injectionAttempts = 0;
        currentItemId = null;
        setTimeout(injectRatingsUI, 250 * softRetryCount);
    }

    async function createRatingsUI(itemId) {
        console.log('[UserRatings] → createRatingsUI started for:', itemId);
        const container = document.createElement('div');
        container.className = 'user-ratings-container';
        container.id = 'user-ratings-ui';
        
        // Get item name for personalized heading
        let itemName = 'this item';
        try {
            console.log('[UserRatings] → Loading item details...');
            const itemDetails = await ApiClient.getItem(ApiClient.getCurrentUserId(), itemId);
            if (itemDetails && itemDetails.Name) {
                itemName = itemDetails.Name;
            }
            console.log('[UserRatings] → Item details loaded:', itemName);
        } catch (error) {
            console.log('[UserRatings] Could not load item name:', error);
        }
        
        // Header
        const header = document.createElement('div');
        header.className = 'user-ratings-header';
        header.innerHTML = '<span>User Ratings</span>';
        
        const avgSpan = document.createElement('span');
        avgSpan.className = 'user-ratings-average';
        avgSpan.id = 'ratings-average-display';
        header.appendChild(avgSpan);
        container.appendChild(header);
        
        // My Rating Section
        const myRatingSection = document.createElement('div');
        myRatingSection.className = 'user-ratings-my-rating';
        
        // Star Rating Section
        const starSection = document.createElement('div');
        starSection.className = 'rating-form-section';
        
        const myRatingTitle = document.createElement('div');
        myRatingTitle.className = 'user-ratings-section-title';
        myRatingTitle.textContent = `How would you rate ${itemName}?`;
        starSection.appendChild(myRatingTitle);
        
        const starRatingContainer = document.createElement('div');
        starRatingContainer.className = 'star-rating-container';
        
        const starContainer = createStarRating(0, true,
            (rating) => {
                updateStarDisplay(starContainer, rating);
                ratingPrompt.style.display = rating === 0 ? 'inline' : 'none';
            },
            (rating) => {
                currentRating = rating;
                updateStarDisplay(starContainer, rating);
                ratingPrompt.style.display = 'none';
            }
        );
        starRatingContainer.appendChild(starContainer);
        
        const ratingPrompt = document.createElement('span');
        ratingPrompt.className = 'rating-prompt';
        ratingPrompt.textContent = 'Select your rating';
        starRatingContainer.appendChild(ratingPrompt);
        
        starSection.appendChild(starRatingContainer);
        myRatingSection.appendChild(starSection);
        
        // Review Text Section
        const reviewSection = document.createElement('div');
        reviewSection.className = 'rating-form-section';
        
        const reviewTitle = document.createElement('div');
        reviewTitle.className = 'user-ratings-section-title';
        reviewTitle.textContent = 'Tell us about your experience';
        reviewSection.appendChild(reviewTitle);
        
        const reviewSubtitle = document.createElement('div');
        reviewSubtitle.className = 'user-ratings-section-subtitle';
        reviewSubtitle.textContent = 'Share your thoughts (optional)';
        reviewSection.appendChild(reviewSubtitle);
        
        const noteInput = document.createElement('textarea');
        noteInput.className = 'rating-note-input';
        noteInput.placeholder = 'Start your review...';
        reviewSection.appendChild(noteInput);
        
        const charCount = document.createElement('div');
        charCount.className = 'rating-char-count';
        charCount.textContent = '0 characters';
        reviewSection.appendChild(charCount);
        
        // Character counter
        noteInput.addEventListener('input', () => {
            const length = noteInput.value.length;
            charCount.textContent = `${length} character${length !== 1 ? 's' : ''}`;
        });
        
        myRatingSection.appendChild(reviewSection);
        
        // Actions
        const actionsContainer = document.createElement('div');
        actionsContainer.className = 'rating-actions';
        
        const saveBtn = document.createElement('button');
        saveBtn.className = 'save-btn';
        saveBtn.textContent = 'Post Rating';
        saveBtn.addEventListener('click', async () => {
            if (currentRating === 0) {
                alert('Please select a rating');
                return;
            }
            
            saveBtn.disabled = true;
            saveBtn.textContent = 'Posting...';
            
            const result = await saveRating(itemId, currentRating, noteInput.value);
            
            if (result.success) {
                saveBtn.textContent = 'Posted!';
                setTimeout(() => {
                    saveBtn.textContent = 'Post Rating';
                    saveBtn.disabled = false;
                }, 2000);
                
                // Reload all ratings
                await displayAllRatings(itemId, container);
                deleteBtn.style.display = 'inline-block';
            } else {
                alert('Error saving rating: ' + result.message);
                saveBtn.textContent = 'Post Rating';
                saveBtn.disabled = false;
            }
        });
        actionsContainer.appendChild(saveBtn);
        
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'delete-btn';
        deleteBtn.textContent = 'Delete Rating';
        deleteBtn.style.display = 'none';
        deleteBtn.addEventListener('click', async () => {
            if (!confirm('Delete your rating?')) {
                return;
            }
            
            deleteBtn.disabled = true;
            deleteBtn.textContent = 'Deleting...';
            
            const result = await deleteRating(itemId);
            
            if (result.success) {
                currentRating = 0;
                noteInput.value = '';
                updateStarDisplay(starContainer, 0);
                deleteBtn.style.display = 'none';
                
                await displayAllRatings(itemId, container);
            } else {
                alert('Error deleting rating: ' + result.message);
            }
            
            deleteBtn.textContent = 'Delete Rating';
            deleteBtn.disabled = false;
        });
        actionsContainer.appendChild(deleteBtn);
        
        myRatingSection.appendChild(actionsContainer);
        container.appendChild(myRatingSection);
        
        // All Ratings Section
        const allRatingsSection = document.createElement('div');
        allRatingsSection.className = 'user-ratings-all';
        allRatingsSection.id = 'all-ratings-section';
        container.appendChild(allRatingsSection);
        
        // Load existing rating
        console.log('[UserRatings] → Loading my rating...');
        const myRating = await loadMyRating(itemId);
        console.log('[UserRatings] → My rating loaded:', myRating);
        if (myRating && myRating.rating) {
            currentRating = myRating.rating;
            updateStarDisplay(starContainer, myRating.rating);
            ratingPrompt.style.display = 'none';
            noteInput.value = myRating.note || '';
            // Update character counter
            const length = noteInput.value.length;
            charCount.textContent = `${length} character${length !== 1 ? 's' : ''}`;
            deleteBtn.style.display = 'inline-block';
        }
        
        // Load all ratings
        console.log('[UserRatings] → Loading all ratings...');
        await displayAllRatings(itemId, container);
        console.log('[UserRatings] → All ratings loaded, returning container');
        
        // Check size after all async operations complete
        setTimeout(() => {
            const rect = container.getBoundingClientRect();
            console.log('[UserRatings] Post-load size check:', rect.width, 'x', rect.height);
            if (rect.width === 0 && rect.height === 0) {
                console.log('[UserRatings] Container has zero size after loading, will trigger refresh');
                // Store flag for size check to handle
                container.dataset.zeroSize = 'true';
            }
        }, 200);
        
        return container;
    }

    async function displayAllRatings(itemId, container) {
        console.log('[UserRatings] → displayAllRatings started');
        const allRatingsSection = container.querySelector('#all-ratings-section');
        const avgDisplay = container.querySelector('#ratings-average-display');
        
        if (!allRatingsSection) {
            console.log('[UserRatings] → No allRatingsSection found, returning early');
            return;
        }
        
        allRatingsSection.innerHTML = '';
        
        console.log('[UserRatings] → Calling loadRatings...');
        const data = await loadRatings(itemId);
        console.log('[UserRatings] → loadRatings returned, processing data...');
        const ratings = data.ratings || [];
        const averageRating = data.averageRating || 0;
        const totalRatings = data.totalRatings || 0;
        
        // Update average display
        if (totalRatings > 0) {
            avgDisplay.textContent = `★ ${averageRating.toFixed(1)} (${totalRatings} ${totalRatings === 1 ? 'rating' : 'ratings'})`;
        } else {
            avgDisplay.textContent = 'No ratings yet';
        }
        
        if (ratings.length === 0) {
            return;
        }
        
        const title = document.createElement('div');
        title.className = 'user-ratings-section-title';
        title.textContent = 'All Ratings';
        allRatingsSection.appendChild(title);
        
        ratings.forEach(rating => {
            const item = document.createElement('div');
            item.className = 'rating-item';
            
            // Header with user, stars, and date
            const header = document.createElement('div');
            header.className = 'rating-item-header';
            
            const leftSide = document.createElement('div');
            const userName = document.createElement('span');
            userName.className = 'rating-item-user';
            userName.textContent = rating.userName || rating.UserName || 'Unknown User';
            leftSide.appendChild(userName);
            
            const stars = document.createElement('span');
            stars.className = 'rating-item-stars';
            const ratingValue = rating.rating || rating.Rating || 0;
            stars.textContent = '★'.repeat(ratingValue) + '☆'.repeat(5 - ratingValue);
            leftSide.appendChild(stars);
            
            header.appendChild(leftSide);
            
            // Date
            const timestamp = rating.timestamp || rating.Timestamp;
            if (timestamp) {
                const date = document.createElement('span');
                date.className = 'rating-item-date';
                const dateObj = new Date(timestamp);
                date.textContent = dateObj.toLocaleDateString(undefined, { 
                    year: 'numeric', 
                    month: 'short', 
                    day: 'numeric' 
                });
                header.appendChild(date);
            }
            
            item.appendChild(header);
            
            // Note
            const noteText = rating.note || rating.Note;
            if (noteText) {
                const note = document.createElement('div');
                note.className = 'rating-item-note';
                note.textContent = noteText;
                item.appendChild(note);
            }
            
            allRatingsSection.appendChild(item);
        });
        console.log('[UserRatings] → displayAllRatings completed');
    }

    let injectionAttempts = 0;
    const maxInjectionAttempts = 30; // Increased from 20
    
    function injectRatingsUI() {
        // Prevent concurrent injections
        if (isInjecting) {
            console.log('[UserRatings] Already injecting, skipping');
            return;
        }
        
        // Get item ID from URL first
        let itemId = null;
        const urlParams = new URLSearchParams(window.location.search);
        itemId = urlParams.get('id');
        
        if (!itemId && window.location.hash.includes('?')) {
            const hashParams = new URLSearchParams(window.location.hash.split('?')[1]);
            itemId = hashParams.get('id');
        }
        
        if (!itemId) {
            const guidMatch = window.location.href.match(/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i);
            if (guidMatch) {
                itemId = guidMatch[1];
            }
        }
        
        if (!itemId) {
            console.log('[UserRatings] No item ID found');
            injectionAttempts = 0;
            return;
        }
        
        // Check if UI already exists - if for same item, skip; if different item, remove it
        const activePage = getActiveDetailPage();
        const existingUI = activePage ? activePage.querySelector('#user-ratings-ui') : null;
        if (existingUI && currentItemId === itemId) {
            console.log('[UserRatings] UI already exists for this item, skipping');
            injectionAttempts = 0;
            return;
        }
        
        // If UI exists for different item, remove it
        if (existingUI && currentItemId !== itemId) {
            console.log('[UserRatings] Removing UI for previous item');
            existingUI.remove();
        }
        
        // Try multiple selector strategies to find the container
        let targetContainer = null;
        
        // Strategy 1: Look for .detailSection inside .detailPagePrimaryContent
        if (activePage) {
            targetContainer = activePage.querySelector('.detailPagePrimaryContent .detailSection');
        }

        // Strategy 2: Look for .detailPagePrimaryContent itself
        if (!targetContainer && activePage) {
            const primaryContent = activePage.querySelector('.detailPagePrimaryContent');
            if (primaryContent) {
                // Check if it has children (content loaded)
                if (primaryContent.children.length > 0) {
                    targetContainer = primaryContent;
                }
            }
        }
        
        // Strategy 3: Look for any detail section
        if (!targetContainer && activePage) {
            targetContainer = activePage.querySelector('.detailSection');
        }

        // Strategy 4: Look for itemDetailPage
        if (!targetContainer && activePage) {
            const detailPage = activePage.querySelector('.detailPageContent');
            if (detailPage) {
                targetContainer = detailPage;
            }
        }
        
        if (!targetContainer) {
            // If container not ready yet, retry with backoff
            if (injectionAttempts < maxInjectionAttempts) {
                injectionAttempts++;
                const retryDelay = Math.min(100 * Math.pow(1.5, injectionAttempts), 3000); // Better exponential backoff
                console.log(`[UserRatings] Container not ready, retry ${injectionAttempts}/${maxInjectionAttempts} in ${retryDelay.toFixed(0)}ms`);
                setTimeout(injectRatingsUI, retryDelay);
            } else {
                // Never reload the page here - just give up for this view.
                console.log('[UserRatings] Max injection attempts reached, not injecting on this page');
                injectionAttempts = 0;
                isInjecting = false;
            }
            return;
        }
        
        currentItemId = itemId;
        isInjecting = true;
        injectionAttempts = 0; // Reset counter on successful injection
        console.log('[UserRatings] Injecting UI for item:', itemId, 'into container:', targetContainer.className);
        
        // Create and inject UI at the end of target container
        createRatingsUI(itemId).then(ui => {
            targetContainer.appendChild(ui);
            
            // Function to check size and handle refresh
            const checkSizeAndRefresh = (checkName) => {
                // UI was removed or the user navigated away - nothing to fix
                if (!ui.isConnected || currentItemId !== itemId) {
                    return true;
                }
                // Page is hidden because the user navigated on - not an error
                if (!getActiveDetailPage() || !getActiveDetailPage().contains(ui)) {
                    return true;
                }
                const rect = ui.getBoundingClientRect();
                const hasZeroSize = rect.width === 0 && rect.height === 0;
                const hasZeroSizeFlag = ui.dataset.zeroSize === 'true';
                
                console.log(`[UserRatings] ${checkName} size check:`, rect.width, 'x', rect.height, hasZeroSize ? '(ZERO)' : '', hasZeroSizeFlag ? '(flagged)' : '');
                
                // Check if zero size or was flagged during creation
                if (hasZeroSize || hasZeroSizeFlag) {
                    // Final check always forces refresh
                    const isFinalCheck = checkName === 'Final';
                    
                    if (isFinalCheck) {
                        // For final check, clear all flags to allow refresh
                        console.log('[UserRatings] Final check detected zero size - forcing refresh');
                        hasTriedRefresh = false; // Allow refresh even if we tried before
                    }
                    
                    console.log('[UserRatings] UI has zero size, triggering refresh', isFinalCheck ? '(FORCED)' : '');
                    ui.remove();
                    isInjecting = false;
                    hasTriedRefresh = false; // Allow refresh to be tried
                    seamlessPageRefresh(itemId, isFinalCheck); // Force if final check
                    return true; // Refresh triggered
                } else {
                    // Clear any zero size flag on success
                    delete ui.dataset.zeroSize;
                    return false; // No refresh needed
                }
            };
            
            // Immediate check (after DOM insertion)
            setTimeout(() => {
                if (!checkSizeAndRefresh('Immediate')) {
                    isInjecting = false;
                }
            }, 100);
            
            // Check after async operations should complete
            setTimeout(() => {
                if (!checkSizeAndRefresh('Post-async')) {
                    if (isInjecting) {
                        isInjecting = false;
                        hasTriedRefresh = false;
                        console.log('[UserRatings] ✓ UI injected successfully');
                    }
                }
            }, 800);
            
            // Final check after longer delay
            setTimeout(() => {
                checkSizeAndRefresh('Final');
            }, 1500);
            
        }).catch(err => {
            console.error('[UserRatings] Error creating UI:', err);
            isInjecting = false;
            injectionAttempts = 0; // Reset so it can try again
        });
    }

    // Monitor for UI that becomes zero-sized (page re-rendered)
    setInterval(() => {
        // Only check on details page
        const currentHash = window.location.hash;
        const isDetailsPage = currentHash.includes('#/details') || currentHash.includes('/details');
        if (!isDetailsPage) {
            return;
        }
        
        // Don't check if we just tried to refresh (prevent loops)
        if (hasTriedRefresh) {
            return;
        }
        
        const ui = getActiveRatingsUI();
        if (ui && currentItemId) {
            const rect = ui.getBoundingClientRect();
            // Check if UI exists but has zero size (hidden or not rendered)
            if (rect.width === 0 && rect.height === 0) {
                // Check if parent container still exists and is visible
                const parent = ui.parentElement;
                if (parent) {
                    const parentRect = parent.getBoundingClientRect();
                    // If parent is visible but UI is not, trigger refresh
                    if (parentRect.width > 0 || parentRect.height > 0) {
                        console.log('[UserRatings] UI became zero-sized, parent visible, triggering refresh');
                        ui.remove();
                        isInjecting = false;
                        seamlessPageRefresh(currentItemId);
                    }
                }
            }
        }
    }, 2000); // Check every 2 seconds
    
    // Watch for page changes with more aggressive detection
    let lastUrl = location.href;
    new MutationObserver((mutations) => {
        const url = location.href;
        
        // Check if URL changed
        if (url !== lastUrl) {
            lastUrl = url;
            
            // Remove old UI when navigating to a new page
            console.log('[UserRatings] Removing old UI on navigation');
            removeAllRatingsUI();
            softRetryCount = 0;
            
            // Reset injection state (don't mark as navigating - let normal navigation proceed)
            isInjecting = false;
            injectionAttempts = 0;
            currentItemId = null;
            hasTriedRefresh = false; // Reset refresh flag for new page

            
            // Try injection with slight delay
            setTimeout(injectRatingsUI, 150);
            return;
        }
        
        // Even if URL didn't change, check if detail page content appeared
        // This handles cases where the page loads but URL was already set
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType === 1) { // Element node
                    // Check if a detail page container was added
                    if (node.classList && (
                        node.classList.contains('detailPagePrimaryContent') ||
                        node.classList.contains('detailSection') ||
                        node.classList.contains('itemDetailPage')
                    )) {
                        console.log('[UserRatings] Detail page container detected, triggering injection');
                        isInjecting = false;
                        injectionAttempts = 0;
                        setTimeout(injectRatingsUI, 100);
                        return;
                    }
                    // Also check children
                    if (node.querySelector && (
                        node.querySelector('.detailPagePrimaryContent') ||
                        node.querySelector('.detailSection') ||
                        node.querySelector('.itemDetailPage')
                    )) {
                        console.log('[UserRatings] Detail page content detected in mutation, triggering injection');
                        isInjecting = false;
                        injectionAttempts = 0;
                        setTimeout(injectRatingsUI, 100);
                        return;
                    }
                }
            }
        }
    }).observe(document.body, { subtree: true, childList: true });

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Initial injection - start with multiple attempts at different intervals
    setTimeout(injectRatingsUI, 100);
    setTimeout(injectRatingsUI, 300);
    setTimeout(injectRatingsUI, 600);

    onLocationChange(() => {
        removeAllRatingsUI();
        softRetryCount = 0;
        isInjecting = false;
        injectionAttempts = 0;
        currentItemId = null;
        hasTriedRefresh = false;
        setTimeout(injectRatingsUI, 100);
        setTimeout(injectRatingsUI, 300);
    });

    // Render the ratings overview (recently rated + all rated items) into a container
    async function displayRatingsList(targetContainer) {
        const ratingsTabContent = targetContainer;

        // Show loading
        ratingsTabContent.innerHTML = '<div style="padding: 3em 2em; text-align: center; color: rgba(255,255,255,0.6);">Loading ratings...</div>';

        try {
            // Get all rated items
            const ratingsData = await apiRequest('api/UserRatings/AllRatedItems');
            const items = ratingsData.items || [];

            // Use Jellyfin's own id format (32 hex digits, no dashes) everywhere
            items.forEach(item => {
                item.itemId = String(item.itemId).replace(/-/g, '').toLowerCase();
            });

            if (items.length === 0) {
                ratingsTabContent.innerHTML = `
                    <div style="padding: 4em 2em; text-align: center;">
                        <div style="font-size: 4em; margin-bottom: 0.5em; opacity: 0.3;">★</div>
                        <div style="font-size: 1.2em; color: rgba(255, 255, 255, 0.6);">No rated items yet</div>
                    </div>
                `;
                return;
            }

            // Fetch item details from Jellyfin
            const itemPromises = items.map(async (item) => {
                try {
                    const itemDetails = await ApiClient.getItem(ApiClient.getCurrentUserId(), item.itemId);
                    return {
                        ...item,
                        details: itemDetails
                    };
                } catch (error) {
                    console.error('[UserRatings] Error loading item details:', error);
                    return null;
                }
            });

            const itemsWithDetails = (await Promise.all(itemPromises)).filter(item => item !== null);

            if (itemsWithDetails.length === 0) {
                ratingsTabContent.innerHTML = `
                    <div style="padding: 4em 2em; text-align: center;">
                        <div style="font-size: 1.2em; color: rgba(255, 255, 255, 0.6);">Could not load item details</div>
                    </div>
                `;
                return;
            }

            // lastRated is an ISO date string - convert it so it can be sorted numerically
            itemsWithDetails.forEach(item => {
                item.lastRatedTimestamp = item.lastRated ? Date.parse(item.lastRated) || 0 : 0;
            });

            // Get plugin configuration
            let recentItemsLimit = 10;
            try {
                // Own endpoint: the regular plugin configuration API is admin-only
                const pluginConfig = await apiRequest('api/UserRatings/Config');
                recentItemsLimit = pluginConfig.recentlyRatedItemsCount || 10;
            } catch (error) {
                // Use default limit of 10
            }

            // Categorize items by type
            const movies = itemsWithDetails.filter(item => item.details.Type === 'Movie');
            const series = itemsWithDetails.filter(item => item.details.Type === 'Series');
            const episodes = itemsWithDetails.filter(item => item.details.Type === 'Episode');

            // Sort each category by most recently rated and limit to configured count
            const sortByRecent = (a, b) => (b.lastRatedTimestamp || 0) - (a.lastRatedTimestamp || 0);
            movies.sort(sortByRecent);
            series.sort(sortByRecent);
            episodes.sort(sortByRecent);
            
            // Slice to show only configured number of recent items
            const recentMovies = movies.slice(0, recentItemsLimit);
            const recentSeries = series.slice(0, recentItemsLimit);
            const recentEpisodes = episodes.slice(0, recentItemsLimit);

            // "Who rated what" panel for a card (shown on hover). One row per user:
            // "★ 4  Anna", the name in that user's own color.
            const MAX_HOVER_ROWS = 7;
            const SAFE_COLOR = /^(hsl\(\d{1,3}, \d{1,3}%, \d{1,3}%\)|#[0-9a-fA-F]{3,8})$/;
            const buildHoverPanel = (item) => {
                const ratings = Array.isArray(item.ratings) ? item.ratings : [];
                if (ratings.length === 0) {
                    return ''; // older server without per-user ratings: no panel
                }

                const shown = ratings.length > MAX_HOVER_ROWS ? ratings.slice(0, MAX_HOVER_ROWS - 1) : ratings;
                const rows = shown.map(r => {
                    const color = SAFE_COLOR.test(r.color || '') ? r.color : '#ffffff';
                    const score = Number.isFinite(Number(r.rating)) ? Number(r.rating) : '?';
                    const name = escapeHtml(r.userName || 'Unknown');
                    return `<div class="ur-card-hover-row">`
                        + `<span class="ur-card-hover-score"><span class="ur-card-hover-star">★</span>${score}</span>`
                        + `<span class="ur-card-hover-user" style="color: ${color};">${name}</span>`
                        + `</div>`;
                }).join('');
                const more = ratings.length > shown.length
                    ? `<div class="ur-card-hover-more">+${ratings.length - shown.length} more</div>`
                    : '';

                return `<div class="ur-card-hover" aria-hidden="true">${rows}${more}</div>`;
            };

            // Function to build the ratings grid HTML for a category
            const buildCategoryGrid = (items) => items.map(item => {
                const details = item.details;
                
                // For episodes, use the series thumbnail instead
                const imageId = details.Type === 'Episode' && details.SeriesId ? details.SeriesId : item.itemId;
                const imageUrl = ApiClient.getImageUrl(imageId, {
                    type: 'Primary',
                    maxHeight: 400,
                    quality: 90
                });

                const title = escapeHtml(details.Name || 'Unknown');
                const rating = item.averageRating.toFixed(1);
                const count = item.totalRatings;
                const serverId = ApiClient.serverId();

                return `
                    <div data-index="0" data-isfolder="${details.IsFolder ? 'true' : 'false'}" data-serverid="${serverId}" data-id="${item.itemId}" data-type="${details.Type}" data-mediatype="${details.MediaType || ''}" class="card portraitCard card-hoverable card-withuserdata" style="min-width: 150px; max-width: 250px;">
                        <div class="cardBox cardBox-bottompadded">
                            <div class="cardScalable">
                                <div class="cardPadder cardPadder-portrait"></div>
                                <a href="#/details?id=${item.itemId}&serverId=${serverId}" data-action="link" class="cardImageContainer cardContent itemAction" aria-label="${title}" style="background-image: url('${imageUrl}');"></a>
                                <div class="cardIndicators cardIndicators-bottomright">
                                    <div style="background: rgba(0,0,0,0.85); padding: 0.4em 0.7em; border-radius: 4px; display: inline-flex; align-items: center; gap: 0.3em;">
                                        <span style="color: #ffd700; font-size: 1.1em;">★</span>
                                        <span style="font-weight: 600;">${rating}</span>
                                        <span style="opacity: 0.7; font-size: 0.85em;">(${count})</span>
                                    </div>
                                </div>
                                ${buildHoverPanel(item)}
                            </div>
                            <div class="cardText cardTextCentered cardText-first">
                                <bdi>
                                    <a href="#/details?id=${item.itemId}&serverId=${serverId}" data-id="${item.itemId}" data-serverid="${serverId}" data-type="${details.Type}" data-action="link" class="itemAction textActionButton" title="${title}">${title}</a>
                                </bdi>
                            </div>
                            <div class="cardText cardTextCentered">&nbsp;</div>
                        </div>
                    </div>
                `;
            }).join('');

            // Build sections HTML matching native Jellyfin structure with explicit spacing
            let sectionsHTML = '<div class="readOnlyContent" style="padding-top: 4em;">';
            
            if (recentMovies.length > 0) {
                sectionsHTML += `
                    <div class="verticalSection">
                        <div class="sectionTitleContainer sectionTitleContainer-cards padded-left">
                            <h2 class="sectionTitle sectionTitle-cards">Recently Rated Movies</h2>
                        </div>
                        <div is="emby-itemscontainer" class="itemsContainer padded-left padded-right vertical-wrap focuscontainer-x" data-margin="0.9%">
                            ${buildCategoryGrid(recentMovies)}
                        </div>
                    </div>
                `;
            }
            
            if (recentSeries.length > 0) {
                sectionsHTML += `
                    <div class="verticalSection">
                        <div class="sectionTitleContainer sectionTitleContainer-cards padded-left">
                            <h2 class="sectionTitle sectionTitle-cards">Recently Rated Shows</h2>
                        </div>
                        <div is="emby-itemscontainer" class="itemsContainer padded-left padded-right vertical-wrap focuscontainer-x" data-margin="0.9%">
                            ${buildCategoryGrid(recentSeries)}
                        </div>
                    </div>
                `;
            }
            
            if (recentEpisodes.length > 0) {
                sectionsHTML += `
                    <div class="verticalSection">
                        <div class="sectionTitleContainer sectionTitleContainer-cards padded-left">
                            <h2 class="sectionTitle sectionTitle-cards">Recently Rated Episodes</h2>
                        </div>
                        <div is="emby-itemscontainer" class="itemsContainer padded-left padded-right vertical-wrap focuscontainer-x" data-margin="0.9%">
                            ${buildCategoryGrid(recentEpisodes)}
                        </div>
                    </div>
                `;
            }
            
            sectionsHTML += '</div>';
            
            // Add "All Rated Items" section with pagination and sorting
            let currentPage = 1;
            const itemsPerPage = 24;
            let currentSort = 'rating-desc';
            let allItems = [...itemsWithDetails];
            
            const renderAllItemsSection = (page, sortBy) => {
                // Sort items
                switch(sortBy) {
                    case 'rating-desc':
                        allItems.sort((a, b) => b.averageRating - a.averageRating);
                        break;
                    case 'rating-asc':
                        allItems.sort((a, b) => a.averageRating - b.averageRating);
                        break;
                    case 'recent':
                        allItems.sort((a, b) => (b.lastRatedTimestamp || 0) - (a.lastRatedTimestamp || 0));
                        break;
                    case 'oldest':
                        allItems.sort((a, b) => (a.lastRatedTimestamp || 0) - (b.lastRatedTimestamp || 0));
                        break;
                    case 'title-asc':
                        allItems.sort((a, b) => (a.details.Name || '').localeCompare(b.details.Name || ''));
                        break;
                    case 'title-desc':
                        allItems.sort((a, b) => (b.details.Name || '').localeCompare(a.details.Name || ''));
                        break;
                    case 'count-desc':
                        allItems.sort((a, b) => b.totalRatings - a.totalRatings);
                        break;
                    case 'count-asc':
                        allItems.sort((a, b) => a.totalRatings - b.totalRatings);
                        break;
                }
                
                // Pagination
                const startIndex = (page - 1) * itemsPerPage;
                const endIndex = startIndex + itemsPerPage;
                const paginatedItems = allItems.slice(startIndex, endIndex);
                const totalPages = Math.ceil(allItems.length / itemsPerPage);
                
                const allItemsSection = document.querySelector('#allItemsSection');
                if (!allItemsSection) return;
                
                const startItem = startIndex + 1;
                const endItem = Math.min(endIndex, allItems.length);
                
                allItemsSection.innerHTML = `
                    <div class="verticalSection">
                        <div class="sectionTitleContainer sectionTitleContainer-cards padded-left">
                            <h2 class="sectionTitle sectionTitle-cards">All Rated Items</h2>
                        </div>
                        <div class="flex align-items-center justify-content-center flex-wrap-wrap padded-top padded-left padded-right padded-bottom focuscontainer-x" style="gap: 1em;">
                            <div class="paging">
                                <div class="listPaging">
                                    <span style="vertical-align:middle;">${startItem}-${endItem} of ${allItems.length}</span>
                                    <div style="display:inline-block;">
                                        <button is="paper-icon-button-light" id="prevPage" class="btnPreviousPage autoSize paper-icon-button-light" ${page === 1 ? 'disabled' : ''}>
                                            <span class="material-icons arrow_back" aria-hidden="true"></span>
                                        </button>
                                        <button is="paper-icon-button-light" id="nextPage" class="btnNextPage autoSize paper-icon-button-light" ${page === totalPages ? 'disabled' : ''}>
                                            <span class="material-icons arrow_forward" aria-hidden="true"></span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <select is="emby-select" id="sortSelect" class="emby-select-withcolor emby-select" style="width: auto;">
                                <option value="rating-desc" ${sortBy === 'rating-desc' ? 'selected' : ''}>Rating: High to Low</option>
                                <option value="rating-asc" ${sortBy === 'rating-asc' ? 'selected' : ''}>Rating: Low to High</option>
                                <option value="title-asc" ${sortBy === 'title-asc' ? 'selected' : ''}>Title: A-Z</option>
                                <option value="title-desc" ${sortBy === 'title-desc' ? 'selected' : ''}>Title: Z-A</option>
                                <option value="recent" ${sortBy === 'recent' ? 'selected' : ''}>Recently Rated</option>
                                <option value="oldest" ${sortBy === 'oldest' ? 'selected' : ''}>Oldest Rated</option>
                                <option value="count-desc" ${sortBy === 'count-desc' ? 'selected' : ''}>Most Ratings</option>
                                <option value="count-asc" ${sortBy === 'count-asc' ? 'selected' : ''}>Least Ratings</option>
                            </select>
                        </div>
                        <div is="emby-itemscontainer" class="itemsContainer vertical-wrap padded-left padded-right">
                            ${buildCategoryGrid(paginatedItems)}
                        </div>
                    </div>
                `;
                
                // Add event listeners
                const sortSelect = document.querySelector('#sortSelect');
                if (sortSelect) {
                    sortSelect.addEventListener('change', (e) => {
                        currentSort = e.target.value;
                        currentPage = 1;
                        renderAllItemsSection(currentPage, currentSort);
                    });
                }
                
                const prevBtn = document.querySelector('#prevPage');
                if (prevBtn && !prevBtn.disabled) {
                    prevBtn.addEventListener('click', () => {
                        currentPage--;
                        renderAllItemsSection(currentPage, currentSort);
                        allItemsSection.scrollIntoView({ behavior: 'smooth' });
                    });
                }
                
                const nextBtn = document.querySelector('#nextPage');
                if (nextBtn && !nextBtn.disabled) {
                    nextBtn.addEventListener('click', () => {
                        currentPage++;
                        renderAllItemsSection(currentPage, currentSort);
                        allItemsSection.scrollIntoView({ behavior: 'smooth' });
                    });
                }
            };
            
            sectionsHTML += '<div id="allItemsSection"></div></div>';
            
            // Display the categorized grid
            ratingsTabContent.innerHTML = sectionsHTML;
            ratingsTabContent.style.pointerEvents = 'auto'; // Ensure clicks work
            
            // Render the "All Items" section
            renderAllItemsSection(currentPage, currentSort);
            

        } catch (error) {
            console.error('[UserRatings] Error displaying ratings list:', error);
            ratingsTabContent.innerHTML = `
                <div style="padding: 2em; background: rgba(229, 57, 53, 0.2); border: 1px solid rgba(229, 57, 53, 0.5); border-radius: 8px; color: #ff6b6b; margin: 2em;">
                    <strong>Error:</strong> ${escapeHtml(error.message)}
                </div>
            `;
        }
    }


    // ------------------------------------------------------------------
    // Ratings overview (Jellyfin 12 layout)
    //
    // The overview has its own URL (#/home?userRatings=1) so it works with
    // the back button and from the mobile menu. Jellyfin renders the home
    // page for it; we show the overview in an overlay on top.
    //
    // Entry points:
    //  - desktop: "User Ratings" button in the top toolbar (next to Favorites)
    //  - mobile:  "User Ratings" entry in the side menu (drawer)
    // ------------------------------------------------------------------
    const OVERVIEW_HASH = '#/home?userRatings=1';
    const STAR_ICON_PATH = 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z';
    const FAVORITES_LINK_SELECTOR = 'a[href="#/home?tab=1"]';

    function isOverviewUrl() {
        const hash = window.location.hash;
        if (!hash.startsWith('#/home?')) return false;
        return new URLSearchParams(hash.split('?')[1]).get('userRatings') === '1';
    }

    function starSvg(svgClass) {
        return `<svg class="${svgClass}" focusable="false" aria-hidden="true" viewBox="0 0 24 24"><path d="${STAR_ICON_PATH}"></path></svg>`;
    }

    function setEntryPointsActive(active) {
        document.querySelectorAll('[data-ratings-nav="toolbar"]').forEach(btn => {
            btn.className = btn.className.replace(active ? /Inherit/g : /Primary/g, active ? 'Primary' : 'Inherit');
        });
        document.querySelectorAll('[data-ratings-nav="drawer"]').forEach(link => {
            link.classList.toggle('Mui-selected', active);
        });
    }

    let htmlOverflowBeforeOverlay = '';
    let overviewRetryTimer = null;

    function closeRatingsOverlay() {
        const overlay = document.querySelector('#userRatingsOverlay');
        if (overlay) {
            overlay.remove();
            document.documentElement.style.overflow = htmlOverflowBeforeOverlay;
        }
    }

    // Jellyfin is logged in and its API client can be used
    function isClientReady() {
        try {
            return !!(window.ApiClient && ApiClient.getCurrentUserId() && ApiClient.accessToken());
        } catch (error) {
            return false;
        }
    }

    // Bottom edge of Jellyfin's top bar, or null while it is not rendered yet
    function getToolbarBottom() {
        const appBar = document.querySelector('.MuiAppBar-root');
        if (!appBar) return null;
        const rect = appBar.getBoundingClientRect();
        if (rect.height === 0) return null;
        return Math.max(0, Math.round(rect.bottom));
    }

    // Keep the overview directly below the top bar (its height can change)
    function positionRatingsOverlay() {
        const overlay = document.querySelector('#userRatingsOverlay');
        const top = getToolbarBottom();
        if (overlay && top !== null) {
            overlay.style.top = `${top}px`;
        }
    }

    function openRatingsOverlay() {
        if (document.querySelector('#userRatingsOverlay')) {
            positionRatingsOverlay();
            return;
        }

        // After a page reload on the overview URL this script can run before
        // Jellyfin has logged in and rendered its top bar. Wait for both.
        const top = getToolbarBottom();
        if (!isClientReady() || top === null) {
            if (!overviewRetryTimer) {
                overviewRetryTimer = setTimeout(() => {
                    overviewRetryTimer = null;
                    syncOverviewWithUrl();
                }, 250);
            }
            return;
        }

        const overlay = document.createElement('div');
        overlay.id = 'userRatingsOverlay';
        overlay.style.cssText = `position: fixed; top: ${top}px; left: 0; right: 0; bottom: 0;`
            + ' overflow-y: auto; z-index: 1000;'
            + ' background: var(--mui-palette-background-default, #101010);';
        overlay.addEventListener('click', (e) => {
            if (!e.target.closest) return;

            // Touch devices have no hover: tapping the average badge of a card
            // shows/hides its "who rated what" panel instead.
            const badge = e.target.closest('.cardIndicators');
            if (badge) {
                const card = badge.closest('.card');
                if (card && card.querySelector('.ur-card-hover') && window.matchMedia('(hover: none)').matches) {
                    const show = !card.classList.contains('ur-card-hover-pinned');
                    overlay.querySelectorAll('.ur-card-hover-pinned').forEach(el => el.classList.remove('ur-card-hover-pinned'));
                    card.classList.toggle('ur-card-hover-pinned', show);
                }
                return; // the badge is not a link
            }

            // Clicking a card link navigates away (Jellyfin handles the click and
            // pushes the new URL). Close the overview right away instead of
            // relying only on noticing the URL change.
            if (isPlainClick(e) && e.target.closest('.card a[href]')) {
                setTimeout(closeRatingsOverlay, 0);
            }
        });
        document.body.appendChild(overlay);
        htmlOverflowBeforeOverlay = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        displayRatingsList(overlay).catch(err => console.error('[UserRatings] Error opening overview:', err));
    }

    // Left click without modifier keys (others open new tabs/windows)
    function isPlainClick(e) {
        return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
    }

    function syncOverviewWithUrl() {
        const active = isOverviewUrl();
        if (active) {
            openRatingsOverlay();
        } else {
            closeRatingsOverlay();
        }
        setEntryPointsActive(active);
    }

    function injectToolbarButton() {
        // Desktop: the toolbar renders Favorites as <a href="#/home?tab=1">
        const favoritesLink = document.querySelector(`.MuiToolbar-root ${FAVORITES_LINK_SELECTOR}`);
        if (!favoritesLink) return;
        const nav = favoritesLink.parentElement;
        if (!nav || nav.querySelector('[data-ratings-nav="toolbar"]')) return;

        // Clone the Favorites button so we get the exact same MUI styling
        const btn = favoritesLink.cloneNode(true);
        btn.setAttribute('href', OVERVIEW_HASH);
        btn.setAttribute('data-ratings-nav', 'toolbar');
        btn.removeAttribute('aria-current');
        btn.className = btn.className.replace(/Primary/g, 'Inherit');

        const startIcon = btn.querySelector('.MuiButton-startIcon');
        const iconClass = startIcon ? startIcon.className : 'MuiButton-icon MuiButton-startIcon';
        const svg = btn.querySelector('svg');
        const svgClass = svg ? svg.getAttribute('class') || '' : '';
        btn.innerHTML = `<span class="${iconClass}">${starSvg(svgClass)}</span>User Ratings`;

        nav.appendChild(btn);
        setEntryPointsActive(isOverviewUrl());
        console.log('[UserRatings] Added "User Ratings" button to toolbar');
    }

    function injectDrawerEntry() {
        // Mobile: the side menu renders Favorites as <li><a href="#/home?tab=1"> ... </a></li>
        const favoritesLink = document.querySelector(`.MuiDrawer-root ${FAVORITES_LINK_SELECTOR}`);
        if (!favoritesLink) return;
        const listItem = favoritesLink.closest('li');
        if (!listItem || !listItem.parentElement) return;
        if (listItem.parentElement.querySelector('[data-ratings-nav="drawer"]')) return;

        const newItem = listItem.cloneNode(true);
        const link = newItem.querySelector('a');
        link.setAttribute('href', OVERVIEW_HASH);
        link.setAttribute('data-ratings-nav', 'drawer');
        link.classList.remove('Mui-selected');

        const svg = link.querySelector('svg');
        if (svg) svg.outerHTML = starSvg(svg.getAttribute('class') || '');
        const text = link.querySelector('.MuiListItemText-primary') || link.querySelector('.MuiTypography-root');
        if (text) text.textContent = 'User Ratings';

        listItem.parentElement.insertBefore(newItem, listItem.nextSibling);
        setEntryPointsActive(isOverviewUrl());
        console.log('[UserRatings] Added "User Ratings" entry to side menu');
    }

    function injectEntryPoints() {
        try {
            injectToolbarButton();
            injectDrawerEntry();
        } catch (error) {
            console.error('[UserRatings] Navigation injection error:', error);
        }
    }

    onLocationChange(syncOverviewWithUrl);

    // Any link outside the overview (toolbar, side menu, ...) leaves it
    document.addEventListener('click', (e) => {
        const overlay = document.querySelector('#userRatingsOverlay');
        if (!overlay || !e.target.closest) return;
        const link = e.target.closest('a[href]');
        if (isPlainClick(e) && link && !overlay.contains(link) && !link.hasAttribute('data-ratings-nav')) {
            setTimeout(closeRatingsOverlay, 0);
        }
    }, true);
    document.addEventListener('keydown', (e) => {
        // Escape leaves the overview and shows the home page.
        // (Not history.back(): after a reload that could leave Jellyfin entirely.)
        if (e.key === 'Escape' && isOverviewUrl() && document.querySelector('#userRatingsOverlay')) {
            window.location.hash = '#/home';
        }
    });

    // React re-renders the toolbar/drawer, so keep re-adding our entries
    let entryPointsScheduled = false;
    new MutationObserver(() => {
        if (entryPointsScheduled) return;
        entryPointsScheduled = true;
        requestAnimationFrame(() => {
            entryPointsScheduled = false;
            injectEntryPoints();
            positionRatingsOverlay();
        });
    }).observe(document.body, { subtree: true, childList: true });

    window.addEventListener('resize', positionRatingsOverlay);

    injectEntryPoints();
    syncOverviewWithUrl();
})();

// CityPluse v2.0 - Firebase Edition
// Import Firebase modules
import { collection, addDoc, getDocs, updateDoc, deleteDoc, doc, query, where, orderBy, onSnapshot } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

// Global Variables
let issues = [];
let users = [];
let currentFilter = 'all';
let adminFilter = 'all';
let isAdminLoggedIn = false;
let currentUser = localStorage.getItem('currentUser') || 'Citizen Reporter';

// Map variables
let reportMap;
let reportMarker;
let mainMap;
let markers = [];
let infoWindows = [];

// Wait for Firebase to initialize
window.addEventListener('load', function() {
    setTimeout(() => {
        if (window.db && window.auth && window.storage) {
            console.log('✅ Firebase initialized successfully!');
            initApp();
        } else {
            console.error('❌ Firebase not initialized');
            alert('Error: Firebase not loaded. Please refresh the page.');
        }
    }, 1000);
});

// Initialize app
function initApp() {
    initUser();
    checkAdminAuth();
    initReportMap();
    loadIssuesFromFirebase();
    setupRealtimeListeners();
}

// Setup real-time listeners
function setupRealtimeListeners() {
    // Listen for issues changes
    const issuesRef = collection(window.db, 'issues');
    onSnapshot(issuesRef, (snapshot) => {
        loadIssuesFromFirebase();
    });
}

// Initialize user
function initUser() {
    document.getElementById('userName').textContent = currentUser;
    updateUserDisplay();
}

// Check admin authentication
function checkAdminAuth() {
    onAuthStateChanged(window.auth, (user) => {
        if (user) {
            isAdminLoggedIn = true;
            document.getElementById('adminContent').style.display = 'block';
            document.getElementById('adminLocked').style.display = 'none';
        } else {
            isAdminLoggedIn = false;
            document.getElementById('adminContent').style.display = 'none';
            document.getElementById('adminLocked').style.display = 'block';
        }
    });
}

// Load issues from Firebase
async function loadIssuesFromFirebase() {
    try {
        const issuesRef = collection(window.db, 'issues');
        const q = query(issuesRef, orderBy('timestamp', 'desc'));
        const querySnapshot = await getDocs(q);
        
        issues = [];
        querySnapshot.forEach((doc) => {
            issues.push({
                id: doc.id,
                ...doc.data()
            });
        });
        
        console.log(`✅ Loaded ${issues.length} issues from Firebase`);
        renderAnalytics();
    } catch (error) {
        console.error('Error loading issues:', error);
    }
}

// Update user display
async function updateUserDisplay() {
    try {
        const usersRef = collection(window.db, 'users');
        const q = query(usersRef, where('name', '==', currentUser));
        const querySnapshot = await getDocs(q);
        
        let points = 0;
        if (!querySnapshot.empty) {
            const userData = querySnapshot.docs[0].data();
            points = userData.points || 0;
        }
        
        document.getElementById('userPoints').textContent = points;
        
        let badge = '🏅';
        if (points >= 100) badge = '🏆';
        else if (points >= 50) badge = '⭐';
        else if (points >= 20) badge = '🌟';
        
        document.getElementById('userBadge').textContent = badge;
    } catch (error) {
        console.error('Error updating user display:', error);
    }
}

// Admin Login - Make functions global
window.showLoginModal = function() {
    document.getElementById('loginModal').classList.add('show');
}

function hideLoginModal() {
    document.getElementById('loginModal').classList.remove('show');
    document.getElementById('loginForm').reset();
    document.getElementById('loginError').textContent = '';
}

document.getElementById('loginForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    const email = document.getElementById('adminEmail').value;
    const password = document.getElementById('adminPassword').value;
    
    try {
        const userCredential = await signInWithEmailAndPassword(window.auth, email, password);
        console.log('✅ Login successful:', userCredential.user.email);
        hideLoginModal();
        alert('✅ Login successful! Welcome Admin.');
        switchTab('admin');
    } catch (error) {
        console.error('Login error:', error);
        let errorMessage = error.message;
        
        // User-friendly error messages
        if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
            errorMessage = 'Invalid email or password';
        } else if (error.code === 'auth/user-not-found') {
            errorMessage = 'User not found';
        } else if (error.code === 'auth/invalid-email') {
            errorMessage = 'Invalid email format';
        }
        
        document.getElementById('loginError').textContent = '❌ ' + errorMessage;
    }
});

async function adminLogout() {
    if (confirm('Are you sure you want to logout?')) {
        try {
            await signOut(window.auth);
            alert('✅ Logged out successfully');
            window.switchTab('report');
        } catch (error) {
            console.error('Logout error:', error);
        }
    }
}

// Make adminLogout global
window.adminLogout = adminLogout;

// Close modal
window.onclick = function(event) {
    const modal = document.getElementById('loginModal');
    if (event.target === modal) hideLoginModal();
}

// Initialize Report Map
function initReportMap() {
    if (typeof google === 'undefined') {
        console.error('Google Maps not loaded');
        return;
    }

    const defaultLocation = { lat: 18.5204, lng: 73.8567 };
    
    reportMap = new google.maps.Map(document.getElementById('reportMap'), {
        center: defaultLocation,
        zoom: 13,
        mapTypeControl: false
    });

    reportMarker = new google.maps.Marker({
        map: reportMap,
        draggable: true,
        position: defaultLocation
    });

    google.maps.event.addListener(reportMarker, 'dragend', function(event) {
        updateLocationFromMarker(event.latLng);
    });

    google.maps.event.addListener(reportMap, 'click', function(event) {
        reportMarker.setPosition(event.latLng);
        updateLocationFromMarker(event.latLng);
    });

    const input = document.getElementById('location');
    const autocomplete = new google.maps.places.Autocomplete(input);
    autocomplete.bindTo('bounds', reportMap);

    autocomplete.addListener('place_changed', function() {
        const place = autocomplete.getPlace();
        if (!place.geometry) return;

        reportMap.setCenter(place.geometry.location);
        reportMarker.setPosition(place.geometry.location);
        
        document.getElementById('latitude').value = place.geometry.location.lat();
        document.getElementById('longitude').value = place.geometry.location.lng();
    });
}

function getCurrentLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            function(position) {
                const pos = {
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                };

                reportMap.setCenter(pos);
                reportMarker.setPosition(pos);
                
                const geocoder = new google.maps.Geocoder();
                geocoder.geocode({ location: pos }, function(results, status) {
                    if (status === 'OK' && results[0]) {
                        document.getElementById('location').value = results[0].formatted_address;
                        document.getElementById('latitude').value = pos.lat;
                        document.getElementById('longitude').value = pos.lng;
                    }
                });
            },
            function() {
                alert('Error: Unable to get your location.');
            }
        );
    } else {
        alert('Error: Your browser doesn\'t support geolocation.');
    }
}

// Make getCurrentLocation global
window.getCurrentLocation = getCurrentLocation;

function updateLocationFromMarker(latLng) {
    const geocoder = new google.maps.Geocoder();
    geocoder.geocode({ location: latLng }, function(results, status) {
        if (status === 'OK' && results[0]) {
            document.getElementById('location').value = results[0].formatted_address;
            document.getElementById('latitude').value = latLng.lat();
            document.getElementById('longitude').value = latLng.lng();
        }
    });
}

// Switch tabs
window.switchTab = function(tabName) {
    if (tabName === 'admin' && !isAdminLoggedIn) {
        document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById('admin').classList.add('active');
        document.getElementById('adminTabBtn').classList.add('active');
        return;
    }

    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(tabName).classList.add('active');
    event.target.classList.add('active');

    if (tabName === 'map') initMainMap();
    if (tabName === 'leaderboard') renderLeaderboard();
    if (tabName === 'admin' && isAdminLoggedIn) renderAdmin();
    if (tabName === 'analytics') renderAnalytics();
}

// Handle form submission
document.getElementById('issueForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const name = document.getElementById('reporterName').value;
    const category = document.getElementById('category').value;
    const location = document.getElementById('location').value;
    const description = document.getElementById('description').value;
    const photoInput = document.getElementById('photo');
    const latitude = document.getElementById('latitude').value;
    const longitude = document.getElementById('longitude').value;
    
    if (!latitude || !longitude) {
        alert('⚠️ Please select a location on the map');
        return;
    }

    const issue = {
        reporterName: name,
        category: category,
        location: location,
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        description: description,
        status: 'new',
        timestamp: new Date(),
        photoUrl: null
    };

    // Show loading
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.textContent = 'Submitting...';
    submitBtn.disabled = true;

    try {
        // Upload photo if exists
        if (photoInput.files[0]) {
            const photoFile = photoInput.files[0];
            const photoRef = ref(window.storage, `issues/${Date.now()}_${photoFile.name}`);
            await uploadBytes(photoRef, photoFile);
            issue.photoUrl = await getDownloadURL(photoRef);
        }

        // Save issue to Firestore
        const docRef = await addDoc(collection(window.db, 'issues'), issue);
        
        // Update user points
        await updateOrCreateUser(name);
        
        currentUser = name;
        localStorage.setItem('currentUser', currentUser);
        
        alert('✅ Issue reported successfully! You earned 10 points!');
        document.getElementById('issueForm').reset();
        
        const defaultLocation = { lat: 18.5204, lng: 73.8567 };
        reportMap.setCenter(defaultLocation);
        reportMarker.setPosition(defaultLocation);
        
        await loadIssuesFromFirebase();
        updateUserDisplay();
    } catch (error) {
        console.error('Error saving issue:', error);
        alert('❌ Error reporting issue. Please try again.');
    } finally {
        submitBtn.textContent = 'Submit Report';
        submitBtn.disabled = false;
    }
});

// Update or create user
async function updateOrCreateUser(userName) {
    try {
        const usersRef = collection(window.db, 'users');
        const q = query(usersRef, where('name', '==', userName));
        const querySnapshot = await getDocs(q);
        
        if (querySnapshot.empty) {
            // Create new user
            await addDoc(usersRef, {
                name: userName,
                points: 10,
                reports: 1
            });
        } else {
            // Update existing user
            const userDoc = querySnapshot.docs[0];
            const userData = userDoc.data();
            await updateDoc(doc(window.db, 'users', userDoc.id), {
                points: (userData.points || 0) + 10,
                reports: (userData.reports || 0) + 1
            });
        }
    } catch (error) {
        console.error('Error updating user:', error);
    }
}

// Initialize Main Map
function initMainMap() {
    if (typeof google === 'undefined') {
        document.getElementById('mainMap').innerHTML = '<div style="padding: 50px; text-align: center;"><h3>⚠️ Google Maps API not loaded</h3></div>';
        return;
    }

    const defaultLocation = { lat: 18.5204, lng: 73.8567 };
    
    mainMap = new google.maps.Map(document.getElementById('mainMap'), {
        center: defaultLocation,
        zoom: 12,
        mapTypeControl: true
    });

    renderMapMarkers();
}

function renderMapMarkers() {
    markers.forEach(marker => marker.setMap(null));
    infoWindows.forEach(infoWindow => infoWindow.close());
    markers = [];
    infoWindows = [];

    const filteredIssues = currentFilter === 'all' ? issues : issues.filter(i => i.status === currentFilter);

    filteredIssues.forEach(issue => {
        if (!issue.latitude || !issue.longitude) return;

        const icons = {
            garbage: '🗑️',
            streetlight: '💡',
            pothole: '🕳️',
            water: '💧',
            electricity: '⚡',
            other: '🔧'
        };

        const colors = {
            new: '#dc3545',
            progress: '#ffc107',
            solved: '#28a745'
        };

        const marker = new google.maps.Marker({
            position: { lat: issue.latitude, lng: issue.longitude },
            map: mainMap,
            title: issue.location,
            icon: {
                path: google.maps.SymbolPath.CIRCLE,
                fillColor: colors[issue.status],
                fillOpacity: 0.8,
                strokeColor: '#ffffff',
                strokeWeight: 2,
                scale: 10
            }
        });

        const timestamp = issue.timestamp?.toDate ? issue.timestamp.toDate().toLocaleString() : 'Unknown';

        const infoWindow = new google.maps.InfoWindow({
            content: `
                <div style="padding: 10px; max-width: 250px;">
                    <h3 style="margin: 0 0 10px 0; color: #667eea;">${icons[issue.category]} ${issue.category.toUpperCase()}</h3>
                    <p style="margin: 5px 0;"><strong>📍 ${issue.location}</strong></p>
                    <p style="margin: 5px 0; color: #666;">${issue.description.substring(0, 100)}...</p>
                    <div style="margin-top: 10px;">
                        <span style="background: ${colors[issue.status]}; color: ${issue.status === 'progress' ? '#000' : '#fff'}; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600;">
                            ${issue.status === 'new' ? '🔴 New' : issue.status === 'progress' ? '🟡 In Progress' : '🟢 Solved'}
                        </span>
                    </div>
                </div>
            `
        });

        marker.addListener('click', function() {
            infoWindows.forEach(iw => iw.close());
            infoWindow.open(mainMap, marker);
            showIssueDetails(issue);
        });

        markers.push(marker);
        infoWindows.push(infoWindow);
    });

    if (markers.length > 0) {
        const bounds = new google.maps.LatLngBounds();
        markers.forEach(marker => bounds.extend(marker.getPosition()));
        mainMap.fitBounds(bounds);
    }
}

function showIssueDetails(issue) {
    const icons = {
        garbage: '🗑️',
        streetlight: '💡',
        pothole: '🕳️',
        water: '💧',
        electricity: '⚡',
        other: '🔧'
    };

    const colors = {
        new: '#dc3545',
        progress: '#ffc107',
        solved: '#28a745'
    };

    const timestamp = issue.timestamp?.toDate ? issue.timestamp.toDate().toLocaleString() : 'Unknown';

    const content = `
        <div style="padding: 10px;">
            <h2 style="color: #667eea; margin-bottom: 15px;">${icons[issue.category]} ${issue.category.toUpperCase()}</h2>
            <div style="margin: 10px 0;">
                <span class="status-badge" style="background: ${colors[issue.status]}; color: ${issue.status === 'progress' ? '#000' : '#fff'}; padding: 6px 15px; border-radius: 20px; font-size: 14px; font-weight: 600;">
                    ${issue.status === 'new' ? '🔴 New' : issue.status === 'progress' ? '🟡 In Progress' : '🟢 Solved'}
                </span>
            </div>
            <p style="margin: 15px 0;"><strong>📍 Location:</strong> ${issue.location}</p>
            <p style="margin: 10px 0;"><strong>👤 Reporter:</strong> ${issue.reporterName}</p>
            <p style="margin: 10px 0;"><strong>🕐 Time:</strong> ${timestamp}</p>
            <p style="margin: 10px 0;"><strong>📝 Description:</strong></p>
            <p style="color: #666; margin: 5px 0;">${issue.description}</p>
            ${issue.photoUrl ? `<img src="${issue.photoUrl}" style="width: 100%; max-width: 350px; height: 200px; object-fit: cover; border-radius: 8px; margin: 15px 0;">` : ''}
            <button class="share-btn" onclick="shareIssue('${issue.id}')" style="margin-top: 15px;">📤 Share Issue</button>
        </div>
    `;

    document.getElementById('issueDetailsContent').innerHTML = content;
    document.getElementById('issueDetailsPanel').style.display = 'block';
}

window.closeIssueDetails = function() {
    document.getElementById('issueDetailsPanel').style.display = 'none';
}

window.filterIssues = function(status) {
    currentFilter = status;
    document.querySelectorAll('#map .filter-btn').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
    renderMapMarkers();
}

window.shareIssue = function(issueId) {
    const issue = issues.find(i => i.id === issueId);
    if (!issue) return;
    
    const text = `🌍 Help solve this issue in our city!\n\n${issue.category.toUpperCase()}: ${issue.description}\n📍 Location: ${issue.location}\n\nReport issues at CityPluse!`;
    
    if (navigator.share) {
        navigator.share({ title: 'CityPluse Issue Report', text: text });
    } else {
        alert('Share this issue:\n\n' + text);
    }
}

// Render leaderboard
async function renderLeaderboard() {
    try {
        const usersRef = collection(window.db, 'users');
        const querySnapshot = await getDocs(usersRef);
        
        const usersList = [];
        querySnapshot.forEach((doc) => {
            usersList.push(doc.data());
        });
        
        usersList.sort((a, b) => b.points - a.points);
        
        const container = document.getElementById('leaderboardContainer');
        
        container.innerHTML = usersList.map((user, index) => {
            let badge = '🏅';
            if (user.points >= 100) badge = '🏆';
            else if (user.points >= 50) badge = '⭐';
            else if (user.points >= 20) badge = '🌟';
            
            return `
                <div class="leaderboard-item">
                    <div class="rank">#${index + 1}</div>
                    <div class="badge">${badge}</div>
                    <div style="flex: 1;">
                        <strong style="font-size: 1.2em;">${user.name}</strong>
                        <div style="color: #666;">
                            📊 ${user.reports} reports | ⭐ ${user.points} points
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading leaderboard:', error);
    }
}

// Render admin panel
async function renderAdmin() {
    await loadIssuesFromFirebase();
    const container = document.getElementById('adminContainer');
    const filteredIssues = adminFilter === 'all' ? issues : issues.filter(i => i.status === adminFilter);
    
    const icons = {
        garbage: '🗑️',
        streetlight: '💡',
        pothole: '🕳️',
        water: '💧',
        electricity: '⚡',
        other: '🔧'
    };
    
    container.innerHTML = filteredIssues.map(issue => {
        const timestamp = issue.timestamp?.toDate ? issue.timestamp.toDate().toLocaleString() : 'Unknown';
        
        return `
        <div class="issue-card ${issue.status}">
            <div class="category-icon">${icons[issue.category]}</div>
            <span class="status-badge status-${issue.status}">
                ${issue.status === 'new' ? '🔴 New' : issue.status === 'progress' ? '🟡 In Progress' : '🟢 Solved'}
            </span>
            <h3>${issue.category.toUpperCase()} Issue</h3>
            <p><strong>📍 Location:</strong> ${issue.location}</p>
            <p><strong>🌐 Coordinates:</strong> ${issue.latitude ? `${issue.latitude.toFixed(4)}, ${issue.longitude.toFixed(4)}` : 'Not available'}</p>
            <p><strong>👤 Reporter:</strong> ${issue.reporterName}</p>
            <p><strong>🕐 Time:</strong> ${timestamp}</p>
            <p><strong>📝 Description:</strong> ${issue.description}</p>
            ${issue.photoUrl ? `<img src="${issue.photoUrl}" class="issue-image">` : ''}
            <div class="admin-controls">
                ${issue.status === 'new' ? `<button class="admin-btn progress-btn" onclick="updateStatus('${issue.id}', 'progress')">Mark In Progress</button>` : ''}
                ${issue.status !== 'solved' ? `<button class="admin-btn solve-btn" onclick="updateStatus('${issue.id}', 'solved')">Mark as Solved</button>` : ''}
                ${issue.latitude ? `<button class="admin-btn view-map-btn" onclick="viewOnMap('${issue.id}')">🗺️ View on Map</button>` : ''}
                <button class="admin-btn delete-btn" onclick="deleteIssue('${issue.id}')">Delete</button>
            </div>
        </div>
    `}).join('');
}

window.filterAdminIssues = function(status) {
    adminFilter = status;
    document.querySelectorAll('#admin .filter-btn').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
    renderAdmin();
}

window.updateStatus = async function(issueId, status) {
    try {
        await updateDoc(doc(window.db, 'issues', issueId), {
            status: status
        });
        await loadIssuesFromFirebase();
        renderAdmin();
        renderAnalytics();
    } catch (error) {
        console.error('Error updating status:', error);
        alert('❌ Error updating status');
    }
}

window.deleteIssue = async function(issueId) {
    if (confirm('Are you sure you want to delete this issue?')) {
        try {
            await deleteDoc(doc(window.db, 'issues', issueId));
            await loadIssuesFromFirebase();
            renderAdmin();
            renderAnalytics();
        } catch (error) {
            console.error('Error deleting issue:', error);
            alert('❌ Error deleting issue');
        }
    }
}

window.viewOnMap = function(issueId) {
    const issue = issues.find(i => i.id === issueId);
    if (issue && issue.latitude && issue.longitude) {
        switchTab('map');
        setTimeout(() => {
            if (mainMap) {
                mainMap.setCenter({ lat: issue.latitude, lng: issue.longitude });
                mainMap.setZoom(15);
                showIssueDetails(issue);
            }
        }, 500);
    }
}

// Render analytics
function renderAnalytics() {
    const total = issues.length;
    const solved = issues.filter(i => i.status === 'solved').length;
    const progress = issues.filter(i => i.status === 'progress').length;
    const newIssues = issues.filter(i => i.status === 'new').length;
    
    document.getElementById('totalIssues').textContent = total;
    document.getElementById('solvedIssues').textContent = solved;
    document.getElementById('progressIssues').textContent = progress;
    document.getElementById('newIssues').textContent = newIssues;
    
    const resolutionRate = total > 0 ? Math.round((solved / total) * 100) : 0;
    document.getElementById('resolutionRate').style.width = resolutionRate + '%';
    document.getElementById('resolutionRate').textContent = resolutionRate + '%';
    
    // Category Chart
    const categories = {
        garbage: 0,
        streetlight: 0,
        pothole: 0,
        water: 0,
        electricity: 0,
        other: 0
    };
    
    issues.forEach(issue => {
        if (categories.hasOwnProperty(issue.category)) {
            categories[issue.category]++;
        }
    });
    
    const icons = {
        garbage: '🗑️',
        streetlight: '💡',
        pothole: '🕳️',
        water: '💧',
        electricity: '⚡',
        other: '🔧'
    };
    
    const chartHTML = Object.keys(categories).map(cat => {
        const count = categories[cat];
        const percentage = total > 0 ? (count / total) * 100 : 0;
        
        return `
            <div style="margin: 15px 0;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                    <span>${icons[cat]} ${cat.charAt(0).toUpperCase() + cat.slice(1)}</span>
                    <strong>${count} (${Math.round(percentage)}%)</strong>
                </div>
                <div class="progress-bar" style="height: 25px;">
                    <div class="progress-fill" style="width: ${percentage}%"></div>
                </div>
            </div>
        `;
    }).join('');
    
    document.getElementById('categoryChart').innerHTML = chartHTML;

    // Location Stats
    const locationMap = {};
    issues.forEach(issue => {
        const loc = issue.location.split(',')[0].trim();
        locationMap[loc] = (locationMap[loc] || 0) + 1;
    });

    const sortedLocations = Object.entries(locationMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

    const locationStatsHTML = sortedLocations.map(([location, count]) => `
        <div class="location-stat-item">
            <span><strong>📍 ${location}</strong></span>
            <span style="background: #667eea; color: white; padding: 5px 15px; border-radius: 15px; font-weight: bold;">${count}</span>
        </div>
    `).join('');

    document.getElementById('locationStats').innerHTML = locationStatsHTML || '<p style="color: #666; text-align: center;">No data available</p>';
}


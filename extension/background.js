// LocalMind Background Service Worker - v4.3

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "save-to-mind", title: "Save to LocalMind", contexts: ["page", "selection", "image", "link"] });
    chrome.contextMenus.create({ id: "open-mind", title: "Open Mindspace", contexts: ["action"] });
  });
});

// Primary Pinned Button Action
chrome.action.onClicked.addListener((tab) => { 
  if (tab.url.startsWith('http')) {
    showAddingUI(tab.id);
    saveItem(tab); 
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "save-to-mind") {
    let data = { title: "", url: tab.url, image: "", price: "", type: "link" };
    if (info.linkUrl) { data.url = info.linkUrl; data.title = info.selectionText || "Saved Link"; }
    if (info.srcUrl) { data.image = info.srcUrl; data.url = info.srcUrl; data.title = "Saved Image"; data.type = "image"; }
    showAddingUI(tab.id);
    saveItem(tab, data);
  } else if (info.menuItemId === "open-mind") { chrome.tabs.create({ url: "dashboard.html" }); }
});

function showAddingUI(tabId) {
    chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: () => {
            const id = 'localmind-toast';
            let toast = document.getElementById(id);
            if (!toast) {
                toast = document.createElement('div');
                toast.id = id;
                Object.assign(toast.style, {
                    position: 'fixed', top: '20px', left: '50%',
                    transform: 'translateX(-50%) translateY(-100px)',
                    padding: '12px 24px', background: '#000', color: '#FFF',
                    borderRadius: '50px', fontSize: '14px', fontWeight: '600',
                    zIndex: '2147483647', fontFamily: 'sans-serif',
                    boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
                    transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                    opacity: '0'
                });
                document.body.appendChild(toast);
            }
            toast.innerText = "Adding to your LocalMind...";
            setTimeout(() => {
                toast.style.transform = 'translateX(-50%) translateY(0)';
                toast.style.opacity = '1';
            }, 10);
            
            setTimeout(() => {
                toast.style.transform = 'translateX(-50%) translateY(-100px)';
                toast.style.opacity = '0';
            }, 2500);
        }
    }).catch(() => {});
}

async function saveItem(tab, overrideData = null) {
  chrome.action.setBadgeText({ text: "..." });
  chrome.action.setBadgeBackgroundColor({ color: "#999" });

  const targetUrl = overrideData?.url || tab.url;
  const isYouTube = targetUrl.includes('youtube.com') || targetUrl.includes('youtu.be');
  const isLetterboxd = targetUrl.includes('letterboxd.com');
  const isSpotify = targetUrl.includes('spotify.com');
  const isGoodreads = targetUrl.includes('goodreads.com');
  
  let scraped = { title: "", channel: "", image: "", price: "", type: "" };
  
  try {
    let funcToInject = scrapePageContent;
    if (isYouTube) funcToInject = scrapeYouTube;
    else if (isLetterboxd) funcToInject = scrapeLetterboxd;
    else if (isSpotify) funcToInject = scrapeSpotify;
    else if (isGoodreads) funcToInject = scrapeGoodreads;

    const [result] = await chrome.scripting.executeScript({ 
        target: { tabId: tab.id }, 
        func: funcToInject 
    });
    if (result && result.result) scraped = result.result;
  } catch(e) { console.warn("Scrape Error:", e); }

  let finalTitle = scraped.title || overrideData?.title || tab.title || "Untitled";
  finalTitle = finalTitle.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '').replace(/ \| YouTube$/, '').replace(/ • Letterboxd$/, '').replace(/ \| Spotify$/, '').replace(/ \| Goodreads$/, '').trim();

  let finalType = overrideData?.type || scraped.type || 'link';
  const finalPrice = overrideData?.price || scraped.price || '';
  
  if (isYouTube) finalType = 'video';
  else if (isLetterboxd) finalType = 'movie';
  else if (isSpotify) finalType = 'music';
  else if (isGoodreads) finalType = 'book';
  else if (finalPrice) finalType = 'product';

  const newItem = {
    id: Date.now().toString(),
    title: finalType === 'image' ? "" : finalTitle,
    subtitle: scraped.channel || (isYouTube ? "" : getHostname(targetUrl)),
    url: targetUrl,
    image: overrideData?.image || scraped.image || '',
    price: finalType === 'product' ? finalPrice : '',
    type: finalType,
    date: new Date().toISOString()
  };

  chrome.storage.local.get(["items"], (result) => {
    const items = result.items || [];
    items.push(newItem);
    chrome.storage.local.set({ items: items }, () => {
      chrome.action.setBadgeText({ text: "OK" });
      chrome.action.setBadgeBackgroundColor({ color: "#000" });
      setTimeout(() => { chrome.action.setBadgeText({ text: "" }); }, 2000);
    });
  });
}

function scrapeGoodreads() { let title = ""; const titleMeta = document.querySelector('meta[property="og:title"]'); if (titleMeta) title = titleMeta.content; let image = ""; const ogImage = document.querySelector('meta[property="og:image"]'); if (ogImage) image = ogImage.content; let author = ""; const authorLink = document.querySelector('.ContributorLinksList__item a, [itemprop="author"] a'); if (authorLink) author = authorLink.innerText.trim(); return { title, channel: author, image, type: 'book', price: '' }; }
function scrapeSpotify() { let title = document.title.replace(' | Spotify', ''); const ogImage = document.querySelector('meta[property="og:image"]'); let artist = ""; const artistMeta = document.querySelector('meta[property="og:description"]'); if (artistMeta) { const parts = artistMeta.content.split(' · '); if (parts.length > 1) artist = parts[1]; } return { title, channel: artist, image: ogImage ? ogImage.content : "", type: 'music', price: '' }; }
function scrapeYouTube() { const url = window.location.href; const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|watch\?v=|&v=)([^#&?]*).*/; const match = url.match(regExp); const videoId = (match && match[2].length >= 11) ? match[2] : null; const h1 = document.querySelector('h1.ytd-video-primary-info-renderer, h1.ytd-shorts-player-overlay-view-model'); const channelLink = document.querySelector('#channel-name a, ytd-channel-name yt-formatted-string'); return { image: videoId ? `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg` : "", title: h1 ? h1.innerText.trim() : document.title, channel: channelLink ? channelLink.innerText.trim() : "", type: 'video' }; }
function scrapeLetterboxd() { const ogImage = document.querySelector('meta[property="og:image"]'); const titleMeta = document.querySelector('meta[property="og:title"]'); const directorMeta = document.querySelector('meta[name="twitter:data1"]'); const director = (directorMeta && document.querySelector('meta[name="twitter:label1"]')?.content === 'Directed by') ? directorMeta.content : ""; return { title: titleMeta ? titleMeta.content : document.title, channel: director ? `Directed by ${director}` : "", image: ogImage ? ogImage.content : "", type: 'movie' }; }
function scrapePageContent() { let image = ""; const ogImage = document.querySelector('meta[property="og:image"]'); if (ogImage) { image = ogImage.content; } else { const imgs = [...document.querySelectorAll('img')]; const bestImg = imgs.reduce((max, img) => { const area = (img.width || 0) * (img.height || 0); return area > max.area ? { el: img, area: area } : max; }, { el: null, area: 0 }); if (bestImg.el && bestImg.area > 5000) image = bestImg.el.src; } let price = ""; const schema = document.querySelector('script[type="application/ld+json"]'); if (schema) { try { const json = JSON.parse(schema.innerText); const products = Array.isArray(json) ? json : [json]; const product = products.find(i => i['@type'] === 'Product'); if (product && product.offers) { const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers; if (offer.price) price = (offer.priceCurrency || '$') + offer.price; } } catch (e) {} } return { image, price, title: document.title, type: price ? 'product' : 'link' }; }
function getHostname(url) { try { return new URL(url).hostname.replace('www.', ''); } catch(e) { return ""; } }
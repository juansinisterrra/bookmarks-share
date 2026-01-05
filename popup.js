(function () {
  const SUPABASE_URL = 'https://lbmwmfpfelioenjqxmli.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_YxfBfm-69u-zcFqLivEp3Q_4L6lG_ws'; // Use publishable key

  // Ensure supabase is available from the library
  if (typeof supabase === 'undefined') {
    console.error('Supabase library not loaded. Check supabase-js.js');
    return;
  }

  const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  document.addEventListener('DOMContentLoaded', () => {
    const tabs = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');
    const folderSelect = document.getElementById('folder-select');
    const shareBtn = document.getElementById('share-btn');
    const shareResult = document.getElementById('share-result');
    const shareIdDisplay = document.getElementById('share-id-display');
    const copyBtn = document.getElementById('copy-btn');
    const importBtn = document.getElementById('import-btn');
    const shareIdInput = document.getElementById('share-id-input');
    const importStatus = document.getElementById('import-status');

    // Export Elements
    const geminiKeyInput = document.getElementById('gemini-key');
    const exportFolderSelect = document.getElementById('export-folder-select');
    const exportBtn = document.getElementById('export-btn');
    const exportLoading = document.getElementById('export-loading');
    const exportOutput = document.getElementById('export-output');
    const copyWhatsAppBtn = document.getElementById('copy-whatsapp-btn');

    // Store analyzed data for WhatsApp copy
    let currentAnalyzedData = null;

    // Load saved API Key
    const savedKey = localStorage.getItem('gemini_api_key');
    if (savedKey) geminiKeyInput.value = savedKey;

    // Save key on change
    geminiKeyInput.addEventListener('change', () => {
      localStorage.setItem('gemini_api_key', geminiKeyInput.value.trim());
    });

    // Tab Switching Logic
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        tabs.forEach(t => t.classList.remove('active'));
        tabContents.forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(`${target}-tab`).classList.add('active');
      });
    });

    // Load Bookmarks (for both dropdowns)
    const loadFolders = () => {
      chrome.bookmarks.getTree((rootNodes) => {
        const folders = [];
        const traverse = (nodes) => {
          for (const node of nodes) {
            if (node.children) {
              folders.push({ id: node.id, title: node.title || 'Root' });
              traverse(node.children);
            }
          }
        };
        traverse(rootNodes);

        // Populate Share Dropdown
        folderSelect.innerHTML = '';
        folders.forEach(folder => {
          const option = document.createElement('option');
          option.value = folder.id;
          option.textContent = folder.title;
          folderSelect.appendChild(option);
        });

        // Populate Export Dropdown
        exportFolderSelect.innerHTML = '';
        folders.forEach(folder => {
          const option = document.createElement('option');
          option.value = folder.id;
          option.textContent = folder.title;
          exportFolderSelect.appendChild(option);
        });
      });
    };

    loadFolders();

    // Share Logic
    shareBtn.addEventListener('click', async () => {
      const folderId = folderSelect.value;
      if (!folderId) return;

      shareBtn.disabled = true;
      shareBtn.textContent = 'Sharing...';

      try {
        // 1. Get folder name
        const [folderNode] = await chrome.bookmarks.get(folderId);
        const folderName = folderNode.title;

        // 2. Get all bookmarks in folder
        const tree = await chrome.bookmarks.getChildren(folderId);
        const bookmarks = tree.filter(node => node.url);

        if (bookmarks.length === 0) {
          alert('This folder is empty.');
          shareBtn.disabled = false;
          shareBtn.textContent = 'Share Folder';
          return;
        }

        // 3. Save to Supabase
        const { data: folderData, error: folderError } = await supabaseClient
          .from('shared_folders')
          .insert([{ name: folderName }])
          .select()
          .single();

        if (folderError) throw folderError;

        const bookmarksToInsert = bookmarks.map((b, index) => ({
          folder_id: folderData.id,
          title: b.title,
          url: b.url,
          position: index
        }));

        const { error: bookmarksError } = await supabaseClient
          .from('bookmarks')
          .insert(bookmarksToInsert);

        if (bookmarksError) throw bookmarksError;

        // 4. Show Result
        shareIdDisplay.textContent = folderData.share_id;
        shareResult.classList.remove('hidden');
        shareBtn.textContent = 'Shared!';
      } catch (err) {
        console.error(err);
        alert('Error sharing folder: ' + err.message);
        shareBtn.disabled = false;
        shareBtn.textContent = 'Share Folder';
      }
    });

    // Copy Logic
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(shareIdDisplay.textContent);
      copyBtn.textContent = 'Copied!';
      setTimeout(() => copyBtn.textContent = 'Copy', 2000);
    });

    // Import Logic
    importBtn.addEventListener('click', async () => {
      const shareId = shareIdInput.value.trim();
      if (!shareId) return;

      importBtn.disabled = true;
      importBtn.textContent = 'Importing...';
      importStatus.textContent = '';

      try {
        // 1. Fetch folder from Supabase
        const { data: folderData, error: folderError } = await supabaseClient
          .from('shared_folders')
          .select('*')
          .eq('share_id', shareId)
          .single();

        if (folderError || !folderData) throw new Error('Invalid Share ID');

        // 2. Fetch bookmarks
        const { data: bookmarks, error: bookmarksError } = await supabaseClient
          .from('bookmarks')
          .select('*')
          .eq('folder_id', folderData.id)
          .order('position', { ascending: true });

        if (bookmarksError) throw bookmarksError;

        // 3. Create folder in Chrome
        const newFolder = await chrome.bookmarks.create({
          title: `Shared: ${folderData.name}`
        });

        // 4. Create bookmarks
        for (const b of bookmarks) {
          await chrome.bookmarks.create({
            parentId: newFolder.id,
            title: b.title,
            url: b.url
          });
        }

        importStatus.style.color = '#10b981';
        importStatus.textContent = 'Folder imported successfully!';
        importBtn.textContent = 'Import Folder';
        importBtn.disabled = false;
        shareIdInput.value = '';
      } catch (err) {
        console.error(err);
        importStatus.style.color = '#ef4444';
        importStatus.textContent = 'Error: ' + err.message;
        importBtn.disabled = false;
        importBtn.textContent = 'Import Folder';
      }
    });

    // Export with Gemini Logic
    exportBtn.addEventListener('click', async () => {
      const folderId = exportFolderSelect.value;
      const apiKey = geminiKeyInput.value.trim();

      if (!folderId) {
        alert('Please select a folder.');
        return;
      }
      if (!apiKey) {
        alert('Please enter your Gemini API Key.');
        return;
      }

      exportBtn.disabled = true;
      exportLoading.classList.remove('hidden');
      exportOutput.classList.add('hidden');
      exportOutput.innerHTML = '';

      try {
        // 1. Get bookmarks
        const tree = await chrome.bookmarks.getChildren(folderId);
        const bookmarks = tree.filter(node => node.url);

        if (bookmarks.length === 0) {
          alert('This folder is empty or has no links.');
          exportBtn.disabled = false;
          exportLoading.classList.add('hidden');
          return;
        }

        // 2. Prepare prompt
        const linksData = bookmarks.map(b => ({ title: b.title, url: b.url }));
        const prompt = `
          Analyze the following list of bookmarks and return ONLY a valid JSON array.
          For each bookmark, provide an object with:
          - "name": The title of the bookmark
          - "type": Category (e.g., Article, Video, Tool, Documentation, Gallery, etc.)
          - "description": A very short description (1 sentence max)
          - "url": The original URL

          Return ONLY the JSON array, no markdown formatting, no code blocks, no additional text.

          Bookmarks:
          ${JSON.stringify(linksData)}
        `;

        // 3. Call Gemini API
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            contents: [{
              parts: [{ text: prompt }]
            }]
          })
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.error?.message || 'Failed to fetch from Gemini API');
        }

        const data = await response.json();
        let responseText = data.candidates[0].content.parts[0].text;

        // 4. Parse JSON and Render as Table
        // Clean up response (remove markdown code blocks if present)
        responseText = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

        let analyzedData;
        try {
          analyzedData = JSON.parse(responseText);
        } catch (parseErr) {
          console.error('Failed to parse JSON:', parseErr);
          exportOutput.innerHTML = '<p style="color: #ef4444;">Failed to parse AI response. Please try again.</p>';
          exportOutput.classList.remove('hidden');
          return;
        }

        // Build HTML table
        let tableHtml = `
          <table class="export-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
        `;

        analyzedData.forEach(item => {
          tableHtml += `
            <tr>
              <td><a href="${item.url}" target="_blank" rel="noopener noreferrer">${item.name}</a></td>
              <td>${item.type}</td>
              <td>${item.description}</td>
            </tr>
          `;
        });

        tableHtml += `
            </tbody>
          </table>
        `;

        exportOutput.innerHTML = tableHtml;
        exportOutput.classList.remove('hidden');

        // Store data for WhatsApp copy and show button
        currentAnalyzedData = analyzedData;
        copyWhatsAppBtn.classList.remove('hidden');

      } catch (err) {
        console.error(err);
        alert('Error: ' + err.message);
      } finally {
        exportBtn.disabled = false;
        exportLoading.classList.add('hidden');
      }
    });

    // WhatsApp Copy Logic
    copyWhatsAppBtn.addEventListener('click', () => {
      if (!currentAnalyzedData || currentAnalyzedData.length === 0) {
        alert('No data to copy.');
        return;
      }

      // Format message for WhatsApp
      let message = '📚 *Bookmark Collection*\n\n';

      currentAnalyzedData.forEach((item, index) => {
        message += `${index + 1}. *${item.name}*\n`;
        message += `   📂 ${item.type}\n`;
        message += `   ${item.description}\n`;
        message += `   🔗 ${item.url}\n\n`;
      });

      message += '━━━━━━━━━━━━━━━━━\n';
      message += '✨ _Shared via Bookmark Share Extension_\n';
      message += '📥 Download: https://juansinisterra.com';

      // Copy to clipboard
      navigator.clipboard.writeText(message).then(() => {
        const originalText = copyWhatsAppBtn.textContent;
        copyWhatsAppBtn.textContent = '✅ Copied!';
        setTimeout(() => {
          copyWhatsAppBtn.textContent = originalText;
        }, 2000);
      }).catch(err => {
        console.error('Failed to copy:', err);
        alert('Failed to copy to clipboard.');
      });
    });

  });
})();

document.addEventListener("DOMContentLoaded", () => {
    // Buttons and Inputs
    const startBtn = document.getElementById("start-btn");
    const stopBtn = document.getElementById("stop-btn");
    const textInput = document.getElementById("text-input");
    const submitBtn = document.getElementById("submit-btn");
    
    // UI Elements
    const statusText = document.getElementById("status");
    const dashboard = document.getElementById("dashboard");
    const loadingState = document.getElementById("loading");

    // Output Elements
    const userTextEl = document.getElementById("user-text");
    const emotionBadge = document.getElementById("emotion-badge");
    const categoryBadge = document.getElementById("category-badge");
    const suggestionsList = document.getElementById("suggestions-list");
    const skillsList = document.getElementById("skills-list");
    const motivationText = document.getElementById("motivation-text");

    let currentAudio = null;

    // Helper: Disable/Enable UI while processing
    function setProcessingState(isProcessing) {
        startBtn.disabled = isProcessing;
        submitBtn.disabled = isProcessing;
        textInput.disabled = isProcessing;
        
        if (isProcessing) {
            dashboard.style.display = "none";
            loadingState.style.display = "flex";
            statusText.style.display = "none";
            // Stop mic button is automatically handled in the voice logic
        } else {
            loadingState.style.display = "none";
            statusText.style.display = "block";
        }
    }

    // Helper: Send text to Backend and Handle Response
    async function processText(transcript) {
        setProcessingState(true);
        userTextEl.innerText = transcript;
        
        try {
            const response = await fetch("/process", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ text: transcript })
            });

            if (!response.ok) {
                let errorMsg = `Server error (${response.status})`;
                try {
                    const errData = await response.json();
                    if (errData.error) errorMsg = errData.error;
                } catch(e) {}
                throw new Error(errorMsg);
            }

            const data = await response.json();
            
            if (data.error) {
                statusText.innerText = "Error: " + data.error;
                setProcessingState(false);
                return;
            }

            // Update DOM with structured AI output
            updateDashboard(data);

            statusText.innerText = "Analysis complete!";
            
            // Play IBM TTS audio response if available
            if (data.audio) {
                const audioSrc = "data:audio/mp3;base64," + data.audio;
                currentAudio = new Audio(audioSrc);
                currentAudio.play().catch(e => console.error("Audio playback failed:", e));
            }

        } catch (error) {
            console.error("Fetch error:", error);
            statusText.innerText = "API Error: " + error.message;
        } finally {
            setProcessingState(false);
        }
    }

    function updateDashboard(data) {
        emotionBadge.innerText = data.emotion || "Unknown";
        categoryBadge.innerText = data.category || "Unknown";
        motivationText.innerText = data.motivation || "";

        suggestionsList.innerHTML = "";
        if (data.suggestions && Array.isArray(data.suggestions)) {
            data.suggestions.forEach(suggestion => {
                const li = document.createElement("li");
                li.innerText = suggestion;
                suggestionsList.appendChild(li);
            });
        }

        skillsList.innerHTML = "";
        if (data.skills && Array.isArray(data.skills)) {
            data.skills.forEach(skill => {
                const li = document.createElement("li");
                li.innerText = skill;
                skillsList.appendChild(li);
            });
        }

        dashboard.style.display = "flex";
    }

    // --- TEXT INPUT LOGIC ---
    submitBtn.addEventListener("click", () => {
        const text = textInput.value.trim();
        if (!text) return;
        
        if (currentAudio) {
            currentAudio.pause();
            currentAudio.currentTime = 0;
        }

        textInput.value = ""; // clear input
        processText(text);
    });

    textInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
            submitBtn.click();
        }
    });

    // --- VOICE INPUT LOGIC ---
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
        statusText.innerText = "Speech Recognition is not supported in this browser. Please try Chrome.";
        startBtn.disabled = true;
    } else {
        const recognition = new SpeechRecognition();
        recognition.continuous = false; 
        recognition.lang = "en-US";
        recognition.interimResults = false;

        startBtn.addEventListener("click", () => {
            if (currentAudio) {
                currentAudio.pause();
                currentAudio.currentTime = 0;
            }
            
            try {
                recognition.start();
                statusText.innerText = "Listening... Speak your mind.";
                statusText.style.display = "block";
                dashboard.style.display = "none";
                loadingState.style.display = "none";
                
                startBtn.disabled = true;
                stopBtn.disabled = false;
                submitBtn.disabled = true;
                textInput.disabled = true;
            } catch (e) {
                console.error("Recognition start error:", e);
            }
        });

        stopBtn.addEventListener("click", () => {
            recognition.stop();
            statusText.innerText = "Stopped listening. Processing...";
            startBtn.disabled = false;
            stopBtn.disabled = true;
            submitBtn.disabled = false;
            textInput.disabled = false;
        });

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            stopBtn.disabled = true; // immediately disable stop
            processText(transcript);
        };

        recognition.onerror = (event) => {
            console.error("Speech Recognition Error:", event.error);
            statusText.innerText = "Microphone error: " + event.error;
            startBtn.disabled = false;
            stopBtn.disabled = true;
            submitBtn.disabled = false;
            textInput.disabled = false;
        };

        recognition.onend = () => {
            startBtn.disabled = false;
            stopBtn.disabled = true;
            submitBtn.disabled = false;
            textInput.disabled = false;
            if(statusText.innerText.includes("Listening")) {
                statusText.innerText = "Speech recognition ended. No speech detected.";
            }
        };
    }
});

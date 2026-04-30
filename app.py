import os
import json
import base64
from flask import Flask, request, jsonify, render_template
import google.generativeai as genai
from ibm_watson import TextToSpeechV1
from ibm_cloud_sdk_core.authenticators import IAMAuthenticator
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

app = Flask(__name__)

# ==========================================
# CONFIGURATION
# ==========================================

# 1. Configure Google Gemini
GENAI_API_KEY = 'AIzaSyBxOVB8-wrt2J2tv5otQWmDtRJrJJKlF2A'
if GENAI_API_KEY:
    genai.configure(api_key=GENAI_API_KEY)
else:
    print("WARNING: GEMINI_API_KEY is not set. AI Processing will fail.")

# 2. Configure IBM Watson Text-to-Speech
IBM_TTS_API_KEY = '18epIknSIodTSWFxTyxF0QXFRM4iFgZZc73vzaV8X8a3'
IBM_TTS_URL = 'https://api.au-syd.text-to-speech.watson.cloud.ibm.com/instances/10218504-c95f-4ad3-a30a-cd03925741b8'

try:
    if IBM_TTS_API_KEY and IBM_TTS_URL:
        authenticator = IAMAuthenticator(IBM_TTS_API_KEY)
        tts = TextToSpeechV1(authenticator=authenticator)
        tts.set_service_url(IBM_TTS_URL)
    else:
        print("WARNING: IBM_TTS_API_KEY or IBM_TTS_URL is not set. Audio output will fail.")
        tts = None
except Exception as e:
    print(f"Error initializing IBM TTS: {e}")
    tts = None

# ==========================================
# ROUTES
# ==========================================

@app.route('/')
def index():
    """Render the main frontend page."""
    return render_template('index.html')

@app.route('/process', methods=['POST'])
def process():
    """
    Handle the voice input text, process it with Gemini to get structured
    JSON data, and convert the motivation text to speech via IBM Watson.
    """
    try:
        data = request.json
        user_text = data.get('text', '')
        
        if not user_text:
            return jsonify({'error': 'No text provided'}), 400
            
        # 1. Call Gemini API for intelligent response
        prompt = f"""
        You are Sage, an AI Voice-Based Career & Emotion Coach. 
        Analyze the following text from a user and provide advice.
        Return the response strictly in JSON format as follows without any markdown wrappers or extra text:
        {{
            "emotion": "Positive/Negative/Neutral",
            "category": "Career/Academic/Personal/Health/Confusion",
            "suggestions": ["suggestion 1", "suggestion 2", "suggestion 3"],
            "skills": ["skill 1", "skill 2", "skill 3"],
            "motivation": "A short motivational sentence"
        }}
        
        User Text: "{user_text}"
        """
        
        # Generation configuration to ensure JSON output
        model = genai.GenerativeModel(
            'gemini-2.5-flash', 
            generation_config={"response_mime_type": "application/json"}
        )
        response = model.generate_content(prompt)
        
        # Parse JSON from Gemini
        try:
            ai_response = json.loads(response.text)
        except json.JSONDecodeError:
            return jsonify({'error': 'Failed to parse AI response as JSON.'}), 500
        
        # 2. Generate a natural, conversational voice text from all fields
        emotion = ai_response.get('emotion', 'neutral').lower()
        category = ai_response.get('category', 'your situation').lower()
        
        suggestions = ai_response.get('suggestions', [])
        suggestions_text = ""
        if len(suggestions) >= 3:
            suggestions_text = f"{suggestions[0]}, {suggestions[1]}, and {suggestions[2]}"
        elif len(suggestions) > 0:
            suggestions_text = ", and ".join(suggestions)
            
        skills = ai_response.get('skills', [])
        skills_text = ""
        if len(skills) >= 3:
            skills_text = f"{skills[0]}, {skills[1]}, and {skills[2]}"
        elif len(skills) > 0:
            skills_text = ", and ".join(skills)
            
        motivation = ai_response.get('motivation', 'You got this!')
        
        # Build the friendly response
        voice_text_parts = [
            f"Hey, I understand you're feeling a bit {emotion}. It seems like you're dealing with {category}."
        ]
        
        if suggestions_text:
            voice_text_parts.append(f"Here's what I'd suggest: {suggestions_text}.")
            
        if skills_text:
            voice_text_parts.append(f"You could also focus on building skills like {skills_text}.")
            
        voice_text_parts.append(f"And remember, {motivation}")
        
        voice_text = " ".join(voice_text_parts)
        
        # Add voice_text to the response payload
        ai_response['voice_text'] = voice_text
        
        audio_base64 = None
        
        if tts:
            try:
                audio_response = tts.synthesize(
                    voice_text,
                    voice='en-US_AllisonV3Voice',
                    accept='audio/mp3'
                ).get_result()
                
                # Encode audio to base64 so frontend can play it easily
                audio_base64 = base64.b64encode(audio_response.content).decode('utf-8')
            except Exception as e:
                print(f"IBM TTS Synthesis Error: {e}")
        
        # Add audio data to the response payload
        ai_response['audio'] = audio_base64
        
        return jsonify(ai_response)
        
    except Exception as e:
        print(f"Error in /process route: {e}")
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    # Start the Flask app
    app.run(debug=True)

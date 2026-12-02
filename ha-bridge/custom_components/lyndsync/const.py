"""Constants for the LyndSync bridge."""

DOMAIN = "lyndsync"

# LyndSync's Firebase project. The web API key is public by design; access is
# controlled by the Firestore rules and the kitchen login.
DEFAULT_API_KEY = "AIzaSyD1j6o12XOgafvBz6z-J130o0WWPjxAbL4"
DEFAULT_PROJECT = "lyndsync"
DEFAULT_EMAIL = "shaun_skehan+kitchen@hotmail.com"
DEFAULT_SPEAKER = "Tydus"

CONF_API_KEY = "api_key"
CONF_PROJECT = "project"
CONF_REFRESH_TOKEN = "refresh_token"
CONF_SPEAKER = "speaker_name"
CONF_AI_TASK = "ai_task_entity"

COLL_ITEMS = "staples"
COLL_SECTIONS = "staplesSections"

# Firebase's free plan allows 50,000 document reads a day for the whole project (all phones too).
# Every 5 minutes the bridge reads only the items marked Need; the full list of staples is read
# again every 6 hours, or before adding if it is more than an hour old.
SCAN_SECONDS = 300
FULL_READ_SECONDS = 6 * 3600
FULL_READ_BEFORE_ADD_SECONDS = 3600
SERVICE_ADD_ITEMS = "add_items"

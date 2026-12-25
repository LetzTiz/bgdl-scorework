-- Beans GD League: refreshes the browser sources by itself after OBS has started
--
-- Install once: OBS > Tools > Scripts > + > choose this file. Keep the file where it is, OBS loads it from there.
-- It does the same as the button "Refresh cache of current page" in the properties of each browser source.

local obs = obslua

local address = "bgdl-standings.pages.dev"   -- only browser sources with this text in their address
local times = {5, 20, 60}                    -- seconds after the start; the later ones help when the internet is slow to connect

local function refresh_all()
  local count, sources = 0, obs.obs_enum_sources()
  if sources ~= nil then
    for _, source in ipairs(sources) do
      if obs.obs_source_get_unversioned_id(source) == "browser_source" then
        local settings = obs.obs_source_get_settings(source)
        local url = obs.obs_data_get_string(settings, "url")
        obs.obs_data_release(settings)
        if address == "" or string.find(url, address, 1, true) then
          local props = obs.obs_source_properties(source)
          local button = obs.obs_properties_get(props, "refreshnocache")
          if button ~= nil then
            obs.obs_property_button_clicked(button, source)
            count = count + 1
          end
          obs.obs_properties_destroy(props)
        end
      end
    end
    obs.source_list_release(sources)
  end
  obs.script_log(obs.LOG_INFO, "refreshed browser sources: " .. count)
end

-- Never refresh by itself while the stream or a recording is running
local function live() return obs.obs_frontend_streaming_active() or obs.obs_frontend_recording_active() end

local seconds = 0
local function tick()
  seconds = seconds + 1
  for _, t in ipairs(times) do
    if t == seconds and not live() then refresh_all() end
  end
  if seconds >= times[#times] then obs.timer_remove(tick) end
end

local function on_event(event)
  if event == obs.OBS_FRONTEND_EVENT_FINISHED_LOADING or event == obs.OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGED then
    seconds = 0
    obs.timer_remove(tick)
    obs.timer_add(tick, 1000)
  end
end

function script_description()
  return "<b>Beans GD League</b><br>Refreshes the league scenes by itself after OBS has started, so you don't have to do it by hand."
end

function script_properties()
  local p = obs.obs_properties_create()
  obs.obs_properties_add_text(p, "address", "Address contains", obs.OBS_TEXT_DEFAULT)
  obs.obs_properties_add_button(p, "now", "Refresh all now", function() refresh_all(); return false end)
  return p
end

function script_defaults(s)
  obs.obs_data_set_default_string(s, "address", address)
end

function script_update(s)
  address = obs.obs_data_get_string(s, "address")
end

function script_load(s) obs.obs_frontend_add_event_callback(on_event) end

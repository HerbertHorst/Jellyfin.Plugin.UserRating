using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.Json;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.UserRatings.Data
{
    /// <summary>
    /// Gives every user a fixed display color. A user gets the next free color
    /// number the first time a color is needed; the assignment is stored in
    /// user-colors.json so a user keeps the same color forever.
    /// Registered as a singleton.
    /// </summary>
    public class UserColorStore
    {
        // Golden angle: consecutive color numbers get hues that are far apart
        private const double HueStep = 137.508;
        private const double HueOffset = 200;

        private readonly string _dataPath;
        private readonly ILogger<UserColorStore> _logger;
        private readonly object _lock = new object();
        private Dictionary<Guid, int> _colorNumbers = new();

        public UserColorStore(IApplicationPaths appPaths, ILogger<UserColorStore> logger)
        {
            _logger = logger;
            _dataPath = Path.Combine(appPaths.PluginConfigurationsPath, "UserRatings", "user-colors.json");
            Directory.CreateDirectory(Path.GetDirectoryName(_dataPath)!);
            Load();
        }

        /// <summary>CSS color for color number <paramref name="number"/> (0, 1, 2, ...).</summary>
        public static string ColorForNumber(int number)
        {
            var hue = (int)Math.Round(((number * HueStep) + HueOffset) % 360);
            return string.Format(CultureInfo.InvariantCulture, "hsl({0}, 85%, 72%)", hue);
        }

        /// <summary>The user's color as a CSS color, e.g. "hsl(200, 85%, 72%)".</summary>
        public string GetColor(Guid userId)
        {
            lock (_lock)
            {
                if (!_colorNumbers.TryGetValue(userId, out var number))
                {
                    number = _colorNumbers.Count == 0 ? 0 : _colorNumbers.Values.Max() + 1;
                    _colorNumbers[userId] = number;
                    Save();
                }

                return ColorForNumber(number);
            }
        }

        private void Load()
        {
            lock (_lock)
            {
                if (!File.Exists(_dataPath))
                {
                    return;
                }

                try
                {
                    var json = File.ReadAllText(_dataPath);
                    _colorNumbers = JsonSerializer.Deserialize<Dictionary<Guid, int>>(json) ?? new();
                }
                catch (Exception e)
                {
                    // Not critical: colors are simply assigned again
                    _logger.LogWarning(e, "[UserRatings] Could not read {Path}, user colors are reassigned", _dataPath);
                    _colorNumbers = new Dictionary<Guid, int>();
                }
            }
        }

        private void Save()
        {
            // Called inside lock(_lock). A failed write must not break the request:
            // the color still works from memory until the next restart.
            try
            {
                var json = JsonSerializer.Serialize(_colorNumbers, new JsonSerializerOptions { WriteIndented = true });
                var tempPath = _dataPath + ".tmp";
                File.WriteAllText(tempPath, json);
                File.Move(tempPath, _dataPath, overwrite: true);
            }
            catch (Exception e)
            {
                _logger.LogWarning(e, "[UserRatings] Could not write {Path}", _dataPath);
            }
        }
    }
}

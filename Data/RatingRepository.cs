using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using Jellyfin.Plugin.UserRatings.Models;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.UserRatings.Data
{
    /// <summary>
    /// Stores all ratings in a JSON file. Registered as a singleton so that all
    /// requests share one in-memory copy and one lock (otherwise concurrent saves
    /// overwrite each other).
    /// </summary>
    public class RatingRepository
    {
        private readonly string _dataPath;
        private readonly ILogger<RatingRepository> _logger;
        private Dictionary<string, UserRating> _ratings = new();
        private readonly object _lock = new object();

        public RatingRepository(IApplicationPaths appPaths, ILogger<RatingRepository> logger)
        {
            _logger = logger;
            _dataPath = Path.Combine(appPaths.PluginConfigurationsPath, "UserRatings", "ratings.json");
            Directory.CreateDirectory(Path.GetDirectoryName(_dataPath)!);
            LoadRatings();
        }

        private void LoadRatings()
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
                    _ratings = JsonSerializer.Deserialize<Dictionary<string, UserRating>>(json) ?? new();
                    _logger.LogInformation("[UserRatings] Loaded {Count} ratings", _ratings.Count);
                }
                catch (Exception e)
                {
                    // Keep the unreadable file instead of overwriting it with an empty list on the next save
                    var backup = _dataPath + ".corrupt-" + DateTime.UtcNow.ToString("yyyyMMddHHmmss", System.Globalization.CultureInfo.InvariantCulture);
                    _logger.LogError(e, "[UserRatings] Could not read {Path}, moved it to {Backup}", _dataPath, backup);
                    try
                    {
                        File.Move(_dataPath, backup);
                    }
                    catch (Exception moveError)
                    {
                        _logger.LogError(moveError, "[UserRatings] Could not back up {Path}", _dataPath);
                    }

                    _ratings = new Dictionary<string, UserRating>();
                }
            }
        }

        private void SaveRatings()
        {
            // Called inside lock(_lock). Write to a temp file first so a crash
            // while writing cannot leave a half-written ratings.json behind.
            var json = JsonSerializer.Serialize(_ratings, new JsonSerializerOptions { WriteIndented = true });
            var tempPath = _dataPath + ".tmp";
            File.WriteAllText(tempPath, json);
            File.Move(tempPath, _dataPath, overwrite: true);
        }

        private static string GetKey(Guid itemId, Guid userId) => $"{itemId}_{userId}";

        public void SaveRating(UserRating rating)
        {
            lock (_lock)
            {
                var key = GetKey(rating.ItemId, rating.UserId);
                _ratings[key] = rating;
                SaveRatings();
            }
        }

        public UserRating? GetRating(Guid itemId, Guid userId)
        {
            lock (_lock)
            {
                var key = GetKey(itemId, userId);
                return _ratings.TryGetValue(key, out var rating) ? rating : null;
            }
        }

        public List<UserRating> GetRatingsForItem(Guid itemId)
        {
            lock (_lock)
            {
                return _ratings.Values
                    .Where(r => r.ItemId == itemId)
                    .OrderByDescending(r => r.Timestamp)
                    .ToList();
            }
        }

        public List<UserRating> GetRatingsForUser(Guid userId)
        {
            lock (_lock)
            {
                return _ratings.Values
                    .Where(r => r.UserId == userId)
                    .OrderByDescending(r => r.Timestamp)
                    .ToList();
            }
        }

        public void DeleteRating(Guid itemId, Guid userId)
        {
            lock (_lock)
            {
                var key = GetKey(itemId, userId);
                _ratings.Remove(key);
                SaveRatings();
            }
        }

        public RatingStats GetStatsForItem(Guid itemId)
        {
            lock (_lock)
            {
                var ratings = _ratings.Values.Where(r => r.ItemId == itemId).ToList();
                
                return new RatingStats
                {
                    AverageRating = ratings.Any() ? ratings.Average(r => r.Rating) : 0,
                    TotalRatings = ratings.Count,
                    UserRatings = ratings.ToDictionary(r => r.UserId, r => r)
                };
            }
        }

        public void DeleteAllRatings()
        {
            lock (_lock)
            {
                _ratings.Clear();
                SaveRatings();
            }
        }

        public List<RatedItemSummary> GetAllRatedItems()
        {
            lock (_lock)
            {
                return _ratings.Values
                    .GroupBy(r => r.ItemId)
                    .Select(g => new RatedItemSummary
                    {
                        ItemId = g.Key,
                        AverageRating = g.Average(r => r.Rating),
                        TotalRatings = g.Count(),
                        LastRated = g.Max(r => r.Timestamp),
                        Ratings = g
                            .OrderByDescending(r => r.Rating)
                            .ThenBy(r => r.UserName, StringComparer.OrdinalIgnoreCase)
                            .ToList()
                    })
                    .OrderByDescending(s => s.LastRated)
                    .ToList();
            }
        }
    }
}

